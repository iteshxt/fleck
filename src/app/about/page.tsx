import { Backdrop } from '@/components/backdrop';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { SITE, describe } from '@/lib/site';
import styles from './about.module.css';

export const metadata = describe('/about', 'About me', 'Fleck is made by Itesh Tomar, a developer who builds AI tools and the products around them.');

export default function About() {
  return (
    <>
      <Header />
      <main className={styles.page}>
        <Backdrop className={styles.backdrop} progress={0.5} scattered={false} />
        <article className={styles.letter}>
          <h1>I’m Itesh. <br />I made Fleck.</h1>
          <p className={styles.first}>
            I’m a developer in the last year of a computer science degree. Most of my time goes into AI: training small models, building agents, and then building the part around them that people actually use.
          </p>
          <p>
            Fleck started as a small annoyance. I was making pictures with Gemini, and every one came with a little star in the corner. The tools I found for removing it wanted my files on their servers first. I didn’t like that, so I made one that never asks for them.
          </p>
          <p>
            Then it grew. With the logo gone I wanted to resize the picture, cut something out of it, or make a small one larger, and the sites for that wanted an upload too. So Fleck has four tools now, and they all work the same way: on your device.
          </p>
          <p>
            Looking back, I do this a lot. I like software that stays on your own machine. <a href="https://chat.dialabs.tech">DiaChat</a> is an AI companion I fine-tuned to run inside a browser tab, so your conversations don’t go anywhere. And the thing I’m working on now, <a href="https://www.iteshxt.me/work/arcee">Arcee</a>, is an agent for Linux desktops. You tell it what you want, it makes a plan and uses your apps to do it, and it checks with you before anything risky.
          </p>
          <p>
            There are smaller ones too. <a href="https://www.hiclippy.online">HiClippy</a> gets text and files from your laptop to your phone with a four-digit code. <a href="https://patentiq.dialabs.tech">PatentIQ</a> reads students’ patent drafts and shows them what’s weak before they file. That one comes from <a href="https://www.dialabs.tech">DiaLabs</a>, an open-source AI lab I co-founded.
          </p>
          <p>
            Fleck is free because your computer does the work, not mine. If a picture doesn’t come out right, or something breaks, <a href={`${SITE.repo}/issues`}>tell me on GitHub</a> or send me an email.
          </p>
          <p className={styles.sign}>Itesh</p>
          <ul className={styles.links} aria-label="Where to find me">
            <li><a href="https://www.iteshxt.me">iteshxt.me</a></li>
            <li><a href={SITE.author}>GitHub</a></li>
            <li><a href="https://www.linkedin.com/in/iteshxt">LinkedIn</a></li>
            <li><a href="https://x.com/iteshxt">X</a></li>
            <li><a href="mailto:mail.iteshxt@gmail.com">mail.iteshxt@gmail.com</a></li>
          </ul>
        </article>
      </main>
      <Footer />
    </>
  );
}
