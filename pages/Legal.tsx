import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Shield, Lock, FileText, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';

interface LegalSection {
  subtitle: string;
  text: string;
}

const Legal: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const getContent = (): { title: string; effectiveDate: string; icon: React.ReactNode; sections: LegalSection[] } => {
    if (pathname.includes('privacy')) {
      return {
        title: 'Privacy Policy',
        effectiveDate: 'Effective December 2026 | Compliant with NDPA 2023',
        icon: <Lock className="w-10 h-10 sm:w-12 sm:h-12 text-brand-interactive" />,
        sections: [
          {
            subtitle: '1. Data Controller & Scope',
            text: 'Everything Beauty ("Company", "we", "our", "us"), operating at https://www.everythingbeauty.app, acts as the Data Controller for personal data collected through our website, web application, and booking communications. This Policy complies with the Nigeria Data Protection Act (NDPA 2023) and applies to all Customers, independent Beauty Agents ("Beauty Agents"), and visitors.'
          },
          {
            subtitle: '2. Information We Collect',
            text: 'We collect only data necessary to operate a safe, reliable beauty marketplace: (a) Identity & Contact Data: full name, email address, WhatsApp/phone number, and account role; (b) Booking & Location Data: service addresses, landmarks, optional GPS coordinates explicitly submitted during checkout, appointment dates/times, and booking notes; (c) Beauty Agent Verification & Portfolio Data: specialty, years of experience, service pricing, portfolio photos/videos, and payout bank details where provided; (d) Technical & Usage Data: device/browser metadata, privacy-friendly page analytics, and local storage keys used solely for session continuity and notification rate-limiting.'
          },
          {
            subtitle: '3. Lawful Basis & How We Use Your Data',
            text: 'We process personal data strictly under lawful bases recognized by the NDPA 2023: (a) Contract Performance — to match Customers with Beauty Agents, dispatch booking confirmations, reminders, and status updates via email and WhatsApp, and facilitate in-app chat; (b) Legitimate Interests — to verify Beauty Agents, prevent fraud, enforce anti-circumvention rules, and improve platform speed and reliability; (c) Consent — for optional GPS pin sharing, Google Sign-In, and promotional updates; and (d) Legal Obligation — to comply with Nigerian tax, regulatory, or lawful law-enforcement requests.'
          },
          {
            subtitle: '4. Data Sharing & Vetted Subprocessors',
            text: 'We never sell, rent, or trade your personal data. Necessary booking details (name, service location, and appointment time) are shared strictly between the Customer and the assigned Beauty Agent to fulfill a confirmed or requested booking. We rely on vetted infrastructure providers bound by strict confidentiality and security standards: Supabase (database, authentication, and media storage), Resend (transactional and notification email delivery), Google Identity Services (optional sign-in), and Vercel (application hosting and aggregate web analytics).'
          },
          {
            subtitle: '5. Security, Access Controls & Credentials',
            text: 'All traffic is encrypted in transit via HTTPS/TLS, server secrets are isolated from browser code, and database records are protected by Row-Level Security policies. While we implement industry-standard safeguards, no internet transmission is 100% immune to risk; users are solely responsible for safeguarding their passwords, OTPs, and devices, and Everything Beauty, its officers, directors, and stakeholders shall not be liable for unauthorized access resulting from user negligence or third-party breaches beyond our reasonable control.'
          },
          {
            subtitle: '6. Data Retention, Age Limit & Your Rights',
            text: 'Everything Beauty is strictly restricted to individuals aged 18 years and older. We retain account and booking records only for as long as your account remains active or as reasonably required for fraud prevention, dispute resolution, and statutory compliance. Under the NDPA 2023, you may request access to, correction of, restriction of, or deletion of your personal data at any time by emailing hello@everythingbeauty.app.'
          }
        ]
      };
    }

    if (pathname.includes('terms')) {
      return {
        title: 'Terms of Service',
        effectiveDate: 'Effective December 2026 | Governed by the Laws of Nigeria',
        icon: <FileText className="w-10 h-10 sm:w-12 sm:h-12 text-brand-interactive" />,
        sections: [
          {
            subtitle: '1. Binding Agreement & Eligibility',
            text: 'By accessing or using https://www.everythingbeauty.app ("Platform"), you agree to be legally bound by these Terms of Service ("Terms") and our Privacy Policy. You represent that you are at least 18 years old and legally capable of entering binding contracts under Nigerian law. We may update these Terms at any time; continued use after updates constitutes binding acceptance.'
          },
          {
            subtitle: '2. Marketplace Intermediary Role (No Employment or Agency)',
            text: 'Everything Beauty is strictly a neutral technology marketplace connecting Customers with independent third-party Beauty Agents. Everything Beauty does NOT provide beauty, hair, nail, barbing, or cosmetic services, and Beauty Agents are NOT employees, partners, agents, or representatives of Everything Beauty. Any contract for beauty services is formed strictly and exclusively between the Customer and the Beauty Agent.'
          },
          {
            subtitle: '3. Health, Allergies, Hygiene & Physical Safety',
            text: 'Customers are solely responsible for disclosing all allergies, skin sensitivities, medical conditions, medications, or pregnancy before any service begins, and for inspecting tools and products prior to application. Beauty Agents are solely responsible for sanitation, sterilization, licensing, and safe execution of their craft. While we review Beauty Agent profiles prior to verification, we do not conduct universal criminal background checks or medical audits and make no warranty regarding physical outcomes or personal safety. Either party may refuse or halt a session immediately if unsafe, abusive, or unsanitary conditions arise.'
          },
          {
            subtitle: '4. Escrow Payment Protection, Refunds & Cancellations',
            text: 'All upfront customer payments are held securely in escrow by Everything Beauty until the appointment is completed. If a customer cancels within policy or a Beauty Agent declines a paid booking, funds remain held and protected by Everything Beauty and are refunded fairly according to cancellation rules. Beauty Agent earnings from completed appointments unlock for manual withdrawal two (2) hours after the service ends. Published service rates are displayed in Nigerian Naira (NGN). Cancellations or rescheduling made at least 4 hours prior to the confirmed appointment time carry no platform penalty unless otherwise stated on the service listing. Late cancellations or no-shows may incur a convenience/dispatch charge or account restriction. Users strictly agree NOT to bypass the Platform or solicit off-platform bookings to evade platform policies or fees; circumvention results in immediate permanent account termination.'
          },
          {
            subtitle: '5. Payout Account Security & 14-Day Update Rule',
            text: 'To protect Beauty Agent earnings from unauthorized changes or account takeover, newly registered accounts complete an initial 20-day verification hold before adding payout bank details. Once saved, payout bank account details may only be updated once every fourteen (14) days. Requests for urgent verified changes during a cooldown window may be reviewed by Everything Beauty support after identity confirmation.'
          },
          {
            subtitle: '6. Zero-Tolerance Conduct & Platform Discretion',
            text: 'Harassment, threats, fraud, fake payment alerts, AI-generated or stolen portfolio media, chargeback abuse, non-consensual recording, or impersonation is strictly prohibited. Everything Beauty reserves the absolute right, without prior notice or liability, to suspend, restrict, or permanently terminate any account, remove any listing, or withhold verification at its sole discretion, and to cooperate with Nigerian law enforcement where required.'
          },
          {
            subtitle: '7. Disclaimer of Warranties',
            text: 'The Platform is provided on an "AS IS" and "AS AVAILABLE" basis without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, uninterrupted uptime, or satisfaction with any Beauty Agent service.'
          },
          {
            subtitle: '8. Strict Limitation of Liability (Company & Stakeholders)',
            text: 'To the fullest extent permitted by applicable Nigerian law, under NO circumstances shall Everything Beauty, nor its founders, directors, officers, employees, shareholders, investors, affiliates, or stakeholders ("Protected Parties"), be liable for any indirect, incidental, special, consequential, or punitive damages, including personal injury, allergic reaction, skin or hair damage, property damage, theft, lost profits, or emotional distress arising out of or relating to the Platform or any in-person service. In all cases, the total aggregate liability of the Protected Parties for any claim shall never exceed the total platform fees actually paid by you to Everything Beauty during the three (3) months preceding the event giving rise to the claim, or NGN 10,000, whichever is less.'
          },
          {
            subtitle: '9. Indemnification & Hold Harmless',
            text: 'You agree to defend, indemnify, and hold harmless Everything Beauty and all Protected Parties (founders, directors, officers, shareholders, employees, and stakeholders) from and against any and all claims, lawsuits, liabilities, damages, losses, regulatory penalties, and legal fees arising from: (a) your use or misuse of the Platform; (b) any beauty service booked, rendered, or received; (c) your breach of these Terms; or (d) your violation of any law or third-party right.'
          },
          {
            subtitle: '10. Governing Law & Binding Arbitration',
            text: 'These Terms are governed by the laws of the Federal Republic of Nigeria. Any dispute shall first be submitted in writing to hello@everythingbeauty.app for good-faith resolution within 14 days. Unresolved disputes shall be referred to and finally resolved by binding individual arbitration in Lagos, Nigeria under the Arbitration and Mediation Act 2023. You waive any right to participate in class-action or representative proceedings. If any provision is held unenforceable, all remaining provisions remain in full force.'
          }
        ]
      };
    }

    return {
      title: 'Partner Agreement',
      effectiveDate: 'Effective December 2026 | Independent Beauty Agent Terms',
      icon: <Shield className="w-10 h-10 sm:w-12 sm:h-12 text-brand-interactive" />,
      sections: [
        {
          subtitle: '1. Independent Contractor Status',
          text: 'By registering or operating as a Beauty Agent ("Partner") on Everything Beauty, you operate strictly as an independent business contractor, not an employee, worker, franchisee, or legal agent of Everything Beauty. You bear sole responsibility for your own tools, products, transportation, insurance, and Nigerian tax obligations.'
        },
        {
          subtitle: '2. Authenticity, Hygiene & Professional Standards',
          text: 'You warrant that all profile details, certifications, and portfolio photos/videos represent your own genuine work, and that you hold any permits required for your craft. You agree to maintain strict tool sterilization, fresh product standards, punctuality, and respectful conduct at every Customer doorstep or studio session.'
        },
        {
          subtitle: '3. Escrow Hold, Payouts & 14-Day Bank Account Rule',
          text: 'Customer payments are held securely in escrow until a booking is completed. If a customer cancels or you decline a paid booking, the funds remain held and are refunded according to platform policy. Earnings from completed bookings unlock for manual withdrawal 2 hours after the service ends. For security, payout bank account details may only be added after your initial 20-day verification period and can only be updated once every 14 days.'
        },
        {
          subtitle: '4. Pricing Transparency, Fees & Non-Circumvention',
          text: 'You must honor the exact Naira (NGN) rates published on your active service listings without surprise surcharges at the Customer doorstep. Everything Beauty may charge disclosed platform service commissions or listing fees. Diverting Platform-introduced Customers off-platform to evade fees or policies is grounds for immediate permanent removal.'
        },
        {
          subtitle: '5. Full Partner Indemnification',
          text: 'You assume 100% liability for the services you perform and agree to indemnify and hold harmless Everything Beauty, its founders, directors, officers, shareholders, and stakeholders against any Customer claim, bodily injury, allergic reaction, property damage, or regulatory dispute arising from your services, products, or conduct.'
        }
      ]
    };
  };

  const data = getContent();

  return (
    <div className="pt-24 sm:pt-32 pb-16 sm:pb-24 bg-brand-surface dark:bg-[#0D0D0D] min-h-screen">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap gap-2.5 mb-6">
          {[
            { label: 'Terms of Service', path: '/terms' },
            { label: 'Privacy Policy', path: '/privacy' },
            { label: 'Partner Agreement', path: '/partner-agreement' },
          ].map((tab) => {
            const active = pathname.includes(tab.path);
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all active:scale-95 ${
                  active
                    ? 'bg-brand-interactive text-white shadow-md shadow-brand-interactive/20'
                    : 'bg-brand-background dark:bg-[#161616] text-[#1A1A1A] dark:text-[#D0D0D0] border border-[#E9ECEF] dark:border-[#262626] hover:border-brand-interactive/50'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-brand-background dark:bg-[#1A1A1A] rounded-3xl sm:rounded-[3rem] p-6 sm:p-10 md:p-16 shadow-2xl border border-[#E9ECEF] dark:border-brand-interactive/20"
        >
          <div className="mb-10 sm:mb-14 flex flex-col md:flex-row items-start md:items-center gap-5 sm:gap-8 pb-8 border-b border-[#E9ECEF] dark:border-[#2A2A2A]">
            <div className="p-4 sm:p-5 bg-brand-surface dark:bg-brand-interactive/10 rounded-2xl sm:rounded-3xl shadow-lg shadow-brand-interactive/15 shrink-0">
              {data.icon}
            </div>
            <div>
              <h1 className="text-3xl sm:text-5xl font-serif font-bold mb-2 text-[#1A1A1A] dark:text-white">
                {data.title}
              </h1>
              <p className="text-sm sm:text-base font-medium text-[#6C757D] dark:text-[#B0B0B0]">
                Everything Beauty Legal &amp; Compliance | {data.effectiveDate}
              </p>
            </div>
          </div>

          <div className="space-y-10 sm:space-y-12 max-w-3xl">
            {data.sections.map((sec, i) => (
              <motion.div
                key={sec.subtitle}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04 }}
                className="group"
              >
                <div className="flex items-start space-x-3 mb-3">
                  <CheckCircle2 className="text-brand-interactive w-5 h-5 mt-1 shrink-0" />
                  <h2 className="text-lg sm:text-2xl font-serif font-bold text-[#1A1A1A] dark:text-white">
                    {sec.subtitle}
                  </h2>
                </div>
                <p className="text-sm sm:text-base text-[#4A4A5A] dark:text-[#B0B0B0] leading-relaxed font-medium pl-8">
                  {sec.text}
                </p>
              </motion.div>
            ))}
          </div>

          <div className="mt-14 sm:mt-20 p-6 sm:p-10 bg-brand-surface dark:bg-[#0D0D0D] rounded-3xl border-2 border-dashed border-brand-interactive/30 text-center">
            <h4 className="text-lg sm:text-xl font-bold mb-2 text-[#1A1A1A] dark:text-white">
              Legal &amp; Data Protection Inquiries
            </h4>
            <p className="text-sm text-[#6C757D] dark:text-[#A0A0A0] mb-6">
              Contact our compliance team at hello@everythingbeauty.app or via our official support desk.
            </p>
            <Link
              to="/contact"
              className="inline-flex items-center text-brand-interactive font-bold text-base group"
            >
              Contact Legal Support <ChevronRight className="ml-1.5 w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default Legal;
