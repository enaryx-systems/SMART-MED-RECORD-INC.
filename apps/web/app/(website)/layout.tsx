import { MedloBot } from "@/components/website/medlo-bot";

/** Shared shell for the public marketing pages: adds the Medlo helper bot. */
export default function WebsiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <MedloBot />
    </>
  );
}
