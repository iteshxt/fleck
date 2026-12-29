import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { Landing } from '@/components/landing/landing';
import { Why } from '@/components/landing/why';
import { PriceSection } from '@/components/price-section';
import { SITE, describe } from '@/lib/site';

export const metadata = describe('/', 'Fleck: edit pictures and videos without uploading them', SITE.description, 'site');

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Landing />
        <Why />
        <PriceSection />
      </main>
      <Footer />
    </>
  );
}
