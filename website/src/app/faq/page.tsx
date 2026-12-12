import { FaqList, faqLd } from "@/components/faq-list";
import { JsonLd } from "@/components/json-ld";
import { PageIntro } from "@/components/ui";
import { FAQ } from "@/lib/faq";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "FAQ: Self-Hosted API Monitoring Questions Answered",
  description:
    "Answers about APIWatch: what it is, pricing (free), installation with Docker, uptime calculation, false-alarm prevention, change detection, SSL monitoring, alerts, security and how it compares to hosted services like UptimeRobot and Pingdom.",
  path: "/faq",
});

export default function FaqPage() {
  return (
    <>
      <JsonLd data={faqLd(FAQ)} />
      <PageIntro eyebrow="FAQ" title="Frequently asked questions">
        Everything people usually ask about APIWatch and self-hosted API monitoring.
      </PageIntro>
      <div className="mx-auto max-w-3xl px-5">
        <FaqList items={FAQ} />
      </div>
    </>
  );
}
