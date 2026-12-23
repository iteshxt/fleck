import {
  BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat,
  Output, QTFF, Quality, VideoSample, VideoSampleSink, VideoSampleSource, type InputVideoTrack, type VideoTrackMetadata,
} from 'mediabunny';
import { blankEncoderSei, finishMp4, type ColourCodes } from '../engine/metadata/metadata.ts';
import { createFrameRemover, findLogo, StrengthMeter, type FrameRemover, type YuvFrame } from '../engine/video/index.ts';
import { cutOut } from '../engine/video/strength.ts';
import { JobError, serve, type Report } from './protocol.ts';
import { findCodec } from './video/encoder.ts';
import { createFrameReader, cropSample } from './video/frames.ts';

const SAMPLES = 24;
const BITRATE = 4; // times the source, which keeps the loss from saving again hard to see

// ISO 23091-2 codes; 2 is "unspecified"
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 };
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
const colourCodes = (c: VideoColorSpaceInit): ColourCodes => [PRIMARIES[c.primaries ?? ''] ?? 2, TRANSFER[c.transfer ?? ''] ?? 2, MATRIX[c.matrix ?? ''] ?? 2];

const micro = (seconds: number) => Math.round(seconds * 1e6);
const toBytes = (d: AllowSharedBufferSource) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));

/**
 * Finds the logo in frames spread over the whole clip, then measures how strong it is in every single frame: videos that
 * were extended or joined can go from an almost solid logo to a faint one.
 */
async function studyLogo(video: InputVideoTrack, colour: VideoColorSpaceInit, frames: number, report: Report) {
  report.step('find');
  const read = createFrameReader(colour);
  const start = await video.getFirstTimestamp();
  const length = await video.computeDuration();
  const times = Array.from({ length: SAMPLES }, (_, i) => start + ((i + 0.5) / SAMPLES) * length);
  const samples: YuvFrame[] = [];
  for await (const s of new VideoSampleSink(video).samplesAtTimestamps(times)) if (s) samples.push(cropSample((await read(s)).frame));
  if (!samples.length) throw new JobError('unreadable', 'The decoder returned no frames');
  const found = findLogo(samples, { fullRange: colour.fullRange === true });
  if (!found.found) return null;

  report.step('measure');
  const { width, height } = samples[0]!;
  const meter = new StrengthMeter(found, width, height);
  const readArea = createFrameReader(colour, meter.area);
  const whole = { x: 0, y: 0, w: meter.area.w, h: meter.area.h };
  let done = 0;
  for await (const s of new VideoSampleSink(video).samples()) {
    meter.addCut(cutOut((await readArea(s)).frame, whole));
    report.progress(++done, frames);
  }
  const strengths = meter.solve();
  if (!strengths.some((n) => n > 0)) return null;
  return { box: found.placement, remover: createFrameRemover(found, width, height, meter, strengths, samples) };
}

serve(async ({ file }, report) => {
  report.step('read');
  using input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF] });
  const video = await input.getPrimaryVideoTrack().catch(() => null);
  if (!video) throw new JobError('unreadable', 'No video track');

  const width = await video.getCodedWidth();
  const height = await video.getCodedHeight();
  const colour = await video.getColorSpace();
  const packets = await video.computePacketStats();
  const rate = await video.computeFrameRateMetrics();
  // A cut-off download still opens, so compare what is there with what its header promises
  const promised = await video.getDurationFromMetadata();
  if (promised !== null && (await video.computeDuration()) < promised - 0.5) throw new JobError('incomplete');
  if (typeof VideoDecoder === 'undefined' || !(await video.canDecode())) throw new JobError('no-video', 'Cannot decode');

  const logo = await studyLogo(video, colour, packets.packetCount, report);

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  output.setMetadataTags({ creationTime: null }); // left alone, it would be "now"
  const track: VideoTrackMetadata = { rotation: await video.getRotation(), languageCode: await video.getLanguageCode() };
  if (rate.frameRateIsConstant && rate.underlyingFrameRate) track.frameRate = rate.underlyingFrameRate;

  let frames = 0;
  let savedSize = '';
  let copyVideo: () => Promise<void>;
  const remover: FrameRemover | undefined = logo?.remover;
  if (!remover) {
    // Nothing to repair: clear the metadata and leave the picture as it is
    const source = new EncodedVideoPacketSource((await video.getCodec())!);
    output.addVideoTrack(source, track);
    copyVideo = async () => {
      const decoderConfig = (await video.getDecoderConfig())!;
      const avcC = (await video.getCodec()) === 'avc' && decoderConfig.description ? toBytes(decoderConfig.description) : null;
      for await (const p of new EncodedPacketSink(video).packets()) {
        if (avcC) blankEncoderSei(p.data, (avcC[4]! & 3) + 1);
        await source.add(p, { decoderConfig });
        report.progress(++frames, packets.packetCount);
      }
    };
  } else {
    const codec = await findCodec(width, height);
    if (!codec) throw new JobError('no-video', `Cannot encode ${width}x${height}`);
    const source = new VideoSampleSource({
      codec: 'avc',
      fullCodecString: codec,
      quality: new Quality({ bitrate: Math.round(packets.averageBitrate * BITRATE) }),
      keyFrameInterval: 5,
      onEncodedPacket(p, meta) {
        blankEncoderSei(p.data);
        const d = meta?.decoderConfig;
        if (d?.codedWidth && d.codedHeight) savedSize ||= `${d.codedWidth}x${d.codedHeight}`;
      },
    });
    output.addVideoTrack(source, track);
    copyVideo = async () => {
      // Ask for a key frame wherever the source needed one or spent far more than usual on a frame: hard cuts.
      // Without this, Chrome's encoder smears the first frames after a cut.
      const cuts = new Set<number>();
      const large = (4 * packets.averageBitrate) / 8 / packets.averagePacketRate;
      for await (const p of new EncodedPacketSink(video).packets(undefined, undefined, { metadataOnly: true })) {
        if (p.type === 'key' || p.byteLength > large) cuts.add(micro(p.timestamp));
      }
      const read = createFrameReader(colour);
      for await (const sample of new VideoSampleSink(video).samples()) {
        const { timestamp, duration } = sample;
        const { frame, data, layout, colorSpace } = await read(sample);
        remover.process(frame);
        const edited = new VideoSample(
          new VideoFrame(data, { format: 'I420', codedWidth: frame.width, codedHeight: frame.height, layout, timestamp: micro(timestamp), colorSpace }),
          { timestamp, duration },
        );
        await source.add(edited, cuts.has(micro(timestamp)) ? { keyFrame: true } : undefined);
        edited.close();
        report.progress(++frames, packets.packetCount);
      }
    };
  }

  // The original sound, packet by packet
  const copySound = await Promise.all((await input.getAudioTracks()).map(async (t) => {
    const source = new EncodedAudioPacketSource((await t.getCodec())!);
    output.addAudioTrack(source, { languageCode: await t.getLanguageCode() });
    const meta = { decoderConfig: (await t.getDecoderConfig())! };
    return async () => {
      for await (const p of new EncodedPacketSink(t).packets()) await source.add(p, meta);
    };
  }));

  report.step(logo ? 'remove' : 'copy');
  try {
    await output.start();
    await Promise.all([copyVideo(), ...copySound.map((copy) => copy())]);
    if (frames !== packets.packetCount) throw new JobError('failed', `${frames} of ${packets.packetCount} frames came through`);
    // Some Android encoders crop to a multiple of 16 without saying so
    if (savedSize && savedSize !== `${width}x${height}`) throw new JobError('no-video', `Saved as ${savedSize} instead of ${width}x${height}`);
    report.step('save');
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  const buffer = target.buffer!;
  finishMp4(new Uint8Array(buffer), logo ? colourCodes(colour) : undefined);
  const at = logo?.box;
  return {
    blob: new Blob([buffer], { type: 'video/mp4' }),
    found: !!logo,
    box: at ? { x: at.x, y: at.y, width: at.size, height: at.size } : null,
    width,
    height,
    trace: remover?.leftover(),
  };
});
