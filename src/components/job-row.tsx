'use client';

import { useEffect, useState } from 'react';
import type { Job } from '@/lib/jobs';
import { cleanName, saveBlob } from '@/lib/save';
import { sayDuration, sayTimeLeft } from '@/lib/time-left';
import { howFar, sayProblem, sayResult, sayStep } from '@/lib/words';
import { Mark } from './mark';
import styles from './job-row.module.css';

interface Props {
  job: Job;
  handheld: boolean;
  /** Whether this file is the one in the large picture. */
  shown: boolean;
  onShow: () => void;
  onCancel: () => void;
  /** Only given when there are other files left. */
  onRemove?: () => void;
}

/** Ticks while the job runs, so the time never looks frozen. */
function useElapsed(job: Job): string {
  const [now, setNow] = useState(0);
  const running = job.status === 'working';
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(performance.now());
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [running]);
  if (running) return sayDuration(Math.max(0, now - job.startedAt));
  return job.status === 'done' ? sayDuration(job.took) : '';
}

export function JobRow({ job, handheld, shown, onShow, onCancel, onRemove }: Props) {
  const elapsed = useElapsed(job);
  const { outcome } = job;
  const file = outcome && new File([outcome.blob], cleanName(job.file.name, outcome.blob.type), { type: outcome.blob.type });
  const shareable = handheld && file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const words = job.status === 'done' ? sayResult(job) : job.status === 'failed' ? sayProblem(job, handheld) : sayStep(job);
  const active = job.status === 'waiting' || job.status === 'working';

  return (
    <li className={styles.row} data-status={job.status} data-found={outcome?.found}>
      <Mark className={styles.mark} dots={40} from={0} progress={howFar(job)} />
      <span className={styles.name}>{job.file.name}</span>
      <span className={styles.time}>{elapsed}</span>
      <span className={styles.words}>
        {words}
        {job.status === 'working' && job.left !== null && <span className={styles.left}>{sayTimeLeft(job.left)}</span>}
      </span>
      {(active || file || !shown || onRemove) && (
        <span className={styles.actions}>
          {file && <button type="button" className={styles.save} onClick={() => saveBlob(file, file.name)}>Download</button>}
          {shareable && <button type="button" className="text-button" onClick={() => void navigator.share({ files: [file] }).catch(() => {})}>Share</button>}
          {!shown && job.status !== 'failed' && <button type="button" className="text-button" onClick={onShow}>View</button>}
          {active && <button type="button" className="text-button" onClick={onCancel}>Cancel</button>}
          {job.status === 'ready' && onRemove && <button type="button" className="text-button" onClick={onRemove}>Remove</button>}
        </span>
      )}
    </li>
  );
}
