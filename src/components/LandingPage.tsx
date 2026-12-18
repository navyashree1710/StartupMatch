import { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import heroDeskImg from "../assets/images/hero_editorial_desk_1797578803966.jpg";

interface LandingPageProps {
  onStart: () => void;
  hasActiveSession: boolean;
  onResumeSession: () => void;
}

const STEPS = [
  {
    number: "01.",
    title: "Share your resume",
    description:
      "Upload a PDF or DOCX. Optionally add your public GitHub link, or a LinkedIn link to include in your email signature — we never open or fetch LinkedIn.",
  },
  {
    number: "02.",
    title: "Confirm your experience and locations",
    description:
      "Review the experience range detected from your resume, choose one or more Indian cities or remote, and filter for startups, established companies, or both.",
  },
  {
    number: "03.",
    title: "Review ranked matches and draft emails",
    description:
      "Openings are deduplicated across sources, scored against your actual projects, and checked for public hiring contacts. Generate a short, editable email one role at a time.",
  },
];

const SOURCES = [
  {
    name: "Public company boards",
    detail:
      "Direct Greenhouse, Lever, and Ashby feeds for an editable list of Indian startups and established companies, plus any extra company names you add.",
  },
  {
    name: "Adzuna India",
    detail:
      "Live India listings fetched through the official Adzuna API, linking straight to the original posting.",
  },
  {
    name: "Hacker News",
    detail:
      'India and remote-in-India posts from the latest "Ask HN: Who is hiring?" thread.',
  },
  {
    name: "Public web search",
    detail:
      "Grounded search for publicly listed openings, including on Naukri, Internshala, and established companies' own career pages.",
  },
];

const FAQS = [
  {
    question: "Is this free?",
    answer:
      "Yes. There is no subscription or paywall — upload your resume and run a match search right away. Signing in with Google is optional if you want to track applications.",
  },
  {
    question: "Do you send emails for me?",
    answer:
      "No. You review, edit, copy, and send every email yourself from your own inbox. Nothing is ever sent automatically.",
  },
  {
    question: "What happens to my resume?",
    answer:
      "We don't store your resume. If you sign in, we save only your job tracker. Your resume text, public GitHub repositories, LinkedIn link, and profile stay in memory while the page is open and are cleared when you start over or close the tab.",
  },
  {
    question: "Will I get a reply?",
    answer:
      "There is no guarantee of a reply. Short, plain emails that reference a real project you built and one concrete detail about the team tend to get better responses than generic templates.",
  },
];

export function LandingPage({
  onStart,
  hasActiveSession,
  onResumeSession,
}: LandingPageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="bg-[#F7F8FA]">
      <section className="max-w-[1200px] mx-auto px-4 sm:px-8 pt-9 pb-14 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="font-display text-[clamp(2rem,4vw,3.5rem)] font-bold leading-[1.06] tracking-[-0.03em] text-[#0F172A] text-balance">
              See who&apos;s hiring for your role right now
            </h1>
            <p className="mt-4 sm:mt-5 text-[16.5px] sm:text-[17px] leading-[1.6] text-[#475569] max-w-[46ch]">
              Matches from startups and established companies, with a contact and a draft email for each.
            </p>

            <div className="mt-7 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-5">
              <button
                type="button"
                onClick={onStart}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-7 py-3.5 text-[15px] font-medium text-white transition-colors duration-150 hover:bg-[#1E3A8A] whitespace-nowrap shrink-0 min-h-[48px]"
              >
                <span>Find my matches</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {hasActiveSession && (
                <button
                  type="button"
                  onClick={onResumeSession}
                  className="inline-flex items-center justify-center text-[14px] font-medium text-[#334155] underline underline-offset-4 decoration-[#CBD5E1] hover:text-[#0F172A] hover:decoration-[#0F172A] transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  Return to current session
                </button>
              )}
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] font-medium text-[#475569]">
              <span>Free</span>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span>Nothing is sent without you</span>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span>We don&apos;t store your resume. If you sign in, we save only your job tracker.</span>
            </div>

            <p className="mt-4 text-[13px] leading-relaxed text-[#64748B]">
              Focused on roles across India — Bengaluru, Hyderabad, Pune, Mumbai, Delhi NCR, Chennai, Kolkata, Ahmedabad, and remote-in-India.
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] sm:min-h-[340px] lg:min-h-[420px] rounded-md overflow-hidden border border-[#E2E6EC] bg-[#E5E9EE]">
              {!imgFailed ? (
                <img
                  src={heroDeskImg}
                  alt="Quiet sunlit minimalist workspace desk with a closed laptop and open notebook"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col justify-between p-8 bg-gradient-to-br from-[#EEF2F6] to-[#E2E8F0] text-[#334155]">
                  <p className="font-display text-lg font-semibold tracking-tight text-[#0F172A]">
                    StartupMatch
                  </p>
                  <div className="space-y-2 border-t border-[#CBD5E1] pt-4 text-sm text-[#475569]">
                    <p>Resume + optional GitHub</p>
                    <p>Ranked India openings</p>
                    <p>Verified public contact &amp; editable draft</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="border-t border-[#E2E6EC] max-w-[1200px] mx-auto px-5 sm:px-8 py-16 lg:py-24"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-[clamp(1.625rem,2.4vw,2.125rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[#0F172A] text-balance">
              Three short steps from resume to outreach
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#475569] max-w-[36ch]">
              Built for any background and seniority — from first internships to senior and staff roles.
            </p>
          </div>
          <div className="lg:col-span-8 divide-y divide-[#E2E6EC] border-t border-b border-[#E2E6EC]">
            {STEPS.map((step) => (
              <div
                key={step.number}
                className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
              >
                <span className="sm:col-span-2 font-mono text-[13px] font-medium tabular-nums text-[#1E40AF]">
                  {step.number}
                </span>
                <div className="sm:col-span-10">
                  <h3 className="text-[16px] font-semibold text-[#0F172A]">{step.title}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-[1.6] text-[#475569] max-w-[60ch]">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="sources"
        className="border-t border-[#E2E6EC] max-w-[1200px] mx-auto px-5 sm:px-8 py-16 lg:py-24"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-[clamp(1.625rem,2.4vw,2.125rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[#0F172A] text-balance">
              Where openings come from
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#475569] max-w-[36ch]">
              Every match shows its source and links back to the original posting. Duplicate roles are merged automatically.
            </p>
          </div>
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-8">
            {SOURCES.map((source) => (
              <div key={source.name} className="border-t border-[#CBD5E1] pt-4">
                <h3 className="text-[15.5px] font-semibold text-[#0F172A]">{source.name}</h3>
                <p className="mt-1.5 text-[14px] leading-[1.6] text-[#475569]">{source.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="privacy" className="bg-white border-y border-[#E2E6EC]">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-start">
          <div className="lg:col-span-4">
            <h2 className="font-display text-[clamp(1.375rem,2vw,1.75rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-[#0F172A]">
              Session-only by design
            </h2>
          </div>
          <div className="lg:col-span-8 space-y-3 text-[15px] leading-[1.65] text-[#475569] max-w-[66ch]">
            <p>
              We don&apos;t store your resume. If you sign in, we save only your job tracker. Your resume is parsed in memory and never saved to disk or a database. Your GitHub repositories, LinkedIn link, and generated profile exist only in your open tab and vanish when you refresh, close the browser, or click Start over.
            </p>
            <p>
              If you choose to sign in with Google, we store only your account ID, email address, and the jobs you add to your tracker (company, role, location, link, source, status, date, and your notes). You can delete all of your tracker data and sign out anytime from the account menu.
            </p>
            <p>
              We only show emails actually found in the job post, on the company&apos;s official website, or in verified public search results. Founder or hiring lead names are shown only when they appear on the company&apos;s own public pages — never guessed or invented.
            </p>
          </div>
        </div>
      </section>

      <section
        id="faq"
        className="max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-16 lg:py-24"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-[clamp(1.625rem,2.4vw,2.125rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[#0F172A]">
              Frequently asked questions
            </h2>
          </div>
          <div className="lg:col-span-8 divide-y divide-[#E2E6EC] border-t border-b border-[#E2E6EC]">
            {FAQS.map((item, idx) => (
              <details key={item.question} className="group py-3 sm:py-5" open={idx === 0}>
                <summary className="flex items-center justify-between gap-4 list-none text-[16px] font-medium text-[#0F172A] min-h-[44px] py-1 [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <ChevronDown
                    className="h-4 w-4 text-[#64748B] shrink-0 transition-transform duration-150 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 pb-1 text-[14.5px] leading-[1.65] text-[#475569] max-w-[62ch]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>

        <div className="mt-12 sm:mt-16 pt-8 sm:pt-10 border-t border-[#E2E6EC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div>
            <p className="font-display text-[20px] font-semibold text-[#0F172A]">
              Ready to see which teams fit your work?
            </p>
            <p className="mt-1 text-[14px] text-[#475569]">
              Takes a minute with your resume.
            </p>
          </div>
          <button
            type="button"
            onClick={onStart}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 py-3 text-[15px] sm:text-[14.5px] font-medium text-white transition-colors duration-150 hover:bg-[#1E3A8A] whitespace-nowrap shrink-0 min-h-[48px]"
          >
            <span>Find my matches</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
