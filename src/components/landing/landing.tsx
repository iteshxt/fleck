'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { handOver, isPicture, isVideo, toolsFor } from '@/lib/hand-over';
import { toolById, TOOLS, type Tool } from '@/lib/tools';
import { Backdrop } from '../backdrop';
import { Demo } from './demo';
import styles from './landing.module.css';

/** Sections that used to be on this page, for links from before the logo remover had its own. */
const MOVED = ['#how', '#limits'];

const fetchExample = async (url: string) => new File([await (await fetch(url)).blob()], 'lighthouse.webp', { type: 'image/webp' });

/** Drop a file first, then say what to do with it. */
export function Landing() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [shape, setShape] = useState(16 / 9);
  const [seen, setSeen] = useState(true);
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const hero = useRef<HTMLElement>(null);
  const example = useRef<File | null>(null);
  const file = files[0];
  const fits = toolsFor(files);

  useEffect(() => {
    if (MOVED.includes(location.hash)) router.replace(`/logo-remover${location.hash}`);
  }, [router]);

  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    setSeen(true);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const take = (list: readonly File[]) => {
    const good = list.filter((f) => isPicture(f) || isVideo(f));
    if (!list.length) return;
    if (!good.length) return setNotice('Fleck works with pictures and videos. Try a JPG, PNG, WebP, MP4 or MOV.');
    setNotice(null);
    setFiles(good);
    if (scrollY > innerHeight / 2) hero.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const open = async (tool: Tool['id'], list = files) => {
    // The example has no logo here, but the logo remover needs one to take off
    handOver(tool === 'logo' && list[0] === example.current ? [await fetchExample('/lighthouse.webp')] : list, tool);
    router.push(toolById(tool).path);
  };

  useEffect(() => {
    const paste = (e: ClipboardEvent) => take([...(e.clipboardData?.files ?? [])]);
    const enter = (e: Event) => {
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: globalThis.DragEvent) => !e.relatedTarget && setOver(false);
    const drop = (e: globalThis.DragEvent) => {
      e.preventDefault();
      setOver(false);
      take([...(e.dataTransfer?.files ?? [])]);
    };
    addEventListener('paste', paste);
    addEventListener('dragover', enter);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('paste', paste);
      removeEventListener('dragover', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  }, []);

  const choose = () => input.current?.click();
  const sample = async () => {
    example.current = await fetchExample('/lighthouse-clean.webp');
    take([example.current]);
  };
  /** A file let go on a panel goes straight into that tool, if the two fit. */
  const dropOn = (tool: Tool) => (e: DragEvent) => {
    const list = [...e.dataTransfer.files];
    if (!tool.ready || !toolsFor(list).includes(tool.id)) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    void open(tool.id, list);
  };

  const panel = (id: Tool['id'], className: string | undefined) => {
    const tool = toolById(id);
    return (
      <Link key={id} href={tool.path} className={`${styles.panel} ${className}`} data-ready={tool.ready} onDrop={dropOn(tool)} draggable={false}>
        <div>
          {!tool.ready && <span className={styles.soon}>Coming soon</span>}
          <h3>{tool.action}</h3>
          <p>{tool.text}</p>
        </div>
        {(id === 'logo' || id === 'images' || id === 'background') && <Demo show={id} className={styles.art} />}
      </Link>
    );
  };

  return (
    <div className={styles.page} data-over={over}>
      <section ref={hero} className={styles.hero} data-loaded={Boolean(file)} style={{ '--shape': shape } as CSSProperties}>
        <Backdrop className={styles.backdrop} progress={0.5} scattered={over} />
        <div className={styles.words}>
          <h1>Edit pictures and videos without uploading them</h1>
          <p className="lead">Drop a file and say what you need. Everything happens on your device.</p>
        </div>
        <div className={styles.bench}>
          <div className={styles.frame} data-seen={seen}>
            {!file || !url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/lighthouse-clean.webp" width="1344" height="756" alt="A lighthouse on a cliff under an orange evening sky" fetchPriority="high" />
            ) : isVideo(file) ? (
              <video src={url} muted autoPlay loop playsInline aria-label={file.name} onLoadedMetadata={(e) => setShape(e.currentTarget.videoWidth / e.currentTarget.videoHeight || 16 / 9)} onError={() => setSeen(false)} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={file.name} onLoad={(e) => setShape(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 16 / 9)} onError={() => setSeen(false)} />
            )}
            {!seen && <p className={styles.blind}>{file?.name}</p>}
            <p className={styles.drophere} aria-hidden="true">Let go to add</p>
          </div>
          <div className={styles.dock}>
            {!file ? (
              <>
                <button type="button" className={styles.pick} onClick={choose}>Choose a file</button>
                <p><span className={styles.mouse}>or drop it here. </span>Pictures and videos.</p>
              </>
            ) : (
              <>
                <p className={styles.ask} id="ask" role="status">What should I do with {files.length > 1 ? `these ${files.length}` : 'it'}?</p>
                <div className={styles.choices} role="group" aria-labelledby="ask">
                  {TOOLS.filter((t) => t.ready && fits.includes(t.id)).map((t) => <button key={t.id} type="button" onClick={() => void open(t.id)}>{t.action}</button>)}
                </div>
              </>
            )}
          </div>
        </div>
        <div className={styles.below}>
          {notice ? <p className={styles.notice} role="status">{notice}</p> : file ? (
            <p><button type="button" className="text-button" onClick={choose}>Choose another file</button></p>
          ) : (
            <p>Nothing to hand? <button type="button" className="text-button" onClick={sample}>Try it with the lighthouse</button></p>
          )}
        </div>
        <input ref={input} type="file" hidden multiple accept="image/*,video/mp4,video/quicktime" onChange={(e) => {
          take([...(e.target.files ?? [])]);
          e.target.value = '';
        }} />
      </section>

      <section id="tools" className={styles.tools} aria-labelledby="all-tools">
        <h2 id="all-tools">What Fleck can do</h2>
        <div className={styles.wall}>
          {panel('logo', styles.logo)}
          {panel('images', styles.images)}
          {panel('background', styles.background)}
          <div className={styles.side}>
            {panel('ai-upscaler', styles.plain)}
            {panel('video-upscaler', styles.plain)}
          </div>
        </div>
      </section>
    </div>
  );
}
