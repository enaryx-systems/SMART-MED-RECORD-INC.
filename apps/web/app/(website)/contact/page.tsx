import { Mail, Phone, ShieldCheck } from "lucide-react";
import { NeuralBackdrop } from "@/components/website/neural-backdrop";
import { PublicFooter } from "@/components/website/public-footer";
import { PublicHeader } from "@/components/website/public-header";
import { ContactForm } from "@/components/website/contact-form";

export default function Contact() {
  return (
    <>
      <PublicHeader />
      <main className="relative overflow-hidden bg-ivory bg-[linear-gradient(rgba(6,63,54,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(6,63,54,0.035)_1px,transparent_1px)] bg-[length:32px_32px]">
        <div className="absolute right-0 top-0 h-full w-1/2 bg-gradient-to-l from-mint/70 to-transparent" />
        <NeuralBackdrop className="opacity-[.05] sm:opacity-[.11]" />
        <div className="relative z-10 mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-[.8fr_1.2fr]">
          <div>
            <span className="text-xs font-bold uppercase tracking-[.2em] text-emerald">
              Start a conversation
            </span>
            <h1 className="mt-4 text-5xl text-pine">
              See what <span className="text-gold">clarity</span> looks like.
            </h1>
            <p className="mt-6 leading-7 text-slate-600">
              Tell us about your typical case and we’ll prepare a free, confidential sample
              workflow.
            </p>
            <div className="mt-10 space-y-5 text-sm font-medium text-pine">
              <div className="flex items-center gap-3">
                <Mail className="text-emerald" /> hello@smartmedrecords.com
              </div>
              <div className="flex items-center gap-3">
                <Phone className="text-emerald" /> +1 (800) 555-0164
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="shrink-0 text-emerald" /> Never include protected health
                information in this form.
              </div>
            </div>
          </div>

          <ContactForm />
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
