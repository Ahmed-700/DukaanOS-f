import { ArrowLeft, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ThemeToggle } from '../components/ui/ThemeToggle';

/**
 * Operator details come from build-time settings (Vercel → dukaanos-f → Environment
 * Variables), so they can be filled in without a code change:
 *   VITE_LEGAL_NAME     business or person operating DukaanOS
 *   VITE_LEGAL_EMAIL    contact email for privacy requests
 *   VITE_LEGAL_ADDRESS  city / country (optional street address)
 * This text is a plain-language starting point, not legal advice: have it reviewed.
 */
const OPERATOR = {
  name: (import.meta.env.VITE_LEGAL_NAME as string | undefined)?.trim() || '[Operator name]',
  email: (import.meta.env.VITE_LEGAL_EMAIL as string | undefined)?.trim() || '[contact email]',
  address: (import.meta.env.VITE_LEGAL_ADDRESS as string | undefined)?.trim() || '[city, country]',
};
const LAST_UPDATED = '26 December 2026';

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <div className="grid size-8 place-items-center rounded-md bg-primary text-white">
          <Store className="size-4" />
        </div>
        <p className="flex-1 text-lg font-semibold">DukaanOS</p>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
        <button type="button" onClick={() => (history.length > 1 ? navigate(-1) : navigate('/'))} className="pressable mb-4 flex items-center gap-1 text-sm font-semibold text-ink-muted">
          <ArrowLeft className="size-4" /> Back
        </button>
        <article className="rounded-md border border-line bg-card p-5 md:p-8">
          <h1 className="font-display text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-ink-muted">Last updated: {LAST_UPDATED}</p>
          <div className="mt-6 space-y-6 text-[0.9375rem] leading-7 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ms-5 [&_li]:list-disc [&_p+p]:mt-2">{children}</div>
        </article>
        <p className="mt-4 text-center text-xs text-ink-muted">
          <Link to="/privacy" className="underline">
            Privacy policy
          </Link>{' '}
          ·{' '}
          <Link to="/terms" className="underline">
            Terms of use
          </Link>
        </p>
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy policy">
      <section>
        <p>
          DukaanOS is a shop management app operated by <b>{OPERATOR.name}</b> ({OPERATOR.address}). This policy explains what information DukaanOS stores, why,
          who can see it, and the choices you have. Questions: <b>{OPERATOR.email}</b>.
        </p>
      </section>
      <section>
        <h2>Who this applies to</h2>
        <ul>
          <li><b>Shop owners and cashiers</b> who use DukaanOS to run their shop.</li>
          <li><b>Customers of those shops</b> whose khata (credit) records are kept in DukaanOS, including anyone who opens a record link or uploads a payment screenshot.</li>
        </ul>
        <p>Each shop decides what it records about its own customers. For that information the shop is responsible, and DukaanOS stores it on the shop’s behalf.</p>
      </section>
      <section>
        <h2>What we store</h2>
        <ul>
          <li><b>Account details:</b> owner email address, cashier usernames, names, and an encrypted (hashed) password and counter PIN. We never see or store passwords in readable form.</li>
          <li><b>Shop details:</b> shop name, and the bank account details the owner enters so customers can pay by transfer.</li>
          <li><b>Business records:</b> sales, items, stock, expenses, refunds with their reasons, shift and day-close figures, and who on the team made each entry.</li>
          <li><b>Customer records:</b> names, optional phone numbers and CNIC, khata balances and history, credit limits.</li>
          <li><b>Photos:</b> payment screenshots uploaded by customers or staff, and supplier bill photos. Photos are shrunk before upload, and location data inside photos is removed.</li>
          <li><b>Technical data:</b> basic logs needed to keep the service secure and working, such as error reports (which page failed and why, with no personal details) and sign-in rate limits.</li>
        </ul>
      </section>
      <section>
        <h2>Why we use it</h2>
        <ul>
          <li>To provide the app: billing, khata, stock, reminders, reports and team access.</li>
          <li>To keep accounts and records secure, prevent misuse and fix problems.</li>
          <li>To send account emails you ask for, such as email verification and password reset.</li>
        </ul>
        <p>We do not sell personal information, and we do not use it for advertising.</p>
      </section>
      <section>
        <h2>Who can see it</h2>
        <ul>
          <li><b>The shop’s own team only.</b> Each shop’s data is kept separate. Cashiers see less than owners (for example, no cost prices or other cashiers’ activity).</li>
          <li><b>Customers</b> can see only their own record, through a private link the shop sends them. Links expire after the number of days the shop chooses (at most 7).</li>
          <li><b>Service providers</b> that host the app on our behalf: database and file storage, web hosting, and email delivery. They process data only to run the service.</li>
          <li><b>Authorities</b> where the law requires it.</li>
        </ul>
      </section>
      <section>
        <h2>How long we keep it</h2>
        <p>
          Business and khata records are kept while the shop’s account is active, because shops rely on a complete history. Sales and khata entries can’t be deleted from inside the
          app (corrections are recorded as credit notes), to keep records honest. When a shop closes its account, its data is deleted on request, except where the law requires us
          to keep it longer. Encrypted backups are kept for up to 30 days.
        </p>
      </section>
      <section>
        <h2>Security</h2>
        <p>
          Data is sent over encrypted connections (HTTPS), access is checked on every request, each shop’s data is isolated, photos are stored privately, and sensitive actions can
          require a PIN. No system is perfectly secure, so please keep your password and PIN private.
        </p>
      </section>
      <section>
        <h2>Your choices</h2>
        <ul>
          <li><b>Shop owners</b> can correct shop and customer details in the app, export their khata, and ask us to delete their shop account.</li>
          <li><b>Customers</b> who want to see, correct or remove their information should contact the shop first. You can also contact us at <b>{OPERATOR.email}</b>.</li>
        </ul>
      </section>
      <section>
        <h2>Changes</h2>
        <p>If we change this policy, we’ll update the date above. For important changes we’ll show a notice in the app.</p>
      </section>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Terms of use">
      <section>
        <p>
          These terms apply to your use of DukaanOS, operated by <b>{OPERATOR.name}</b> ({OPERATOR.address}). By creating an account or using the app you agree to them.
          Contact: <b>{OPERATOR.email}</b>.
        </p>
      </section>
      <section>
        <h2>Your account</h2>
        <ul>
          <li>Keep your password and counter PIN private. You’re responsible for what happens under your account.</li>
          <li>Owners are responsible for the cashier accounts they create, and for turning off access when someone leaves.</li>
          <li>Give accurate information, and only record customers you actually do business with.</li>
        </ul>
      </section>
      <section>
        <h2>Your records</h2>
        <ul>
          <li>Your shop’s records belong to you. You give us permission to store and process them only to provide DukaanOS.</li>
          <li>DukaanOS helps you keep accounts, but you remain responsible for checking your figures, cash and bank, and for any tax or legal obligations of your business.</li>
          <li>Payment screenshots are shown as uploaded. Always confirm a payment in your own bank account before approving it.</li>
        </ul>
      </section>
      <section>
        <h2>Customers and messages</h2>
        <ul>
          <li>Only send reminders, statements and record links to your own customers, and respect their wishes if they ask you to stop.</li>
          <li>Messages are sent from your own WhatsApp; DukaanOS doesn’t send WhatsApp messages for you.</li>
        </ul>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>Don’t misuse DukaanOS: no unlawful activity, no attempts to access other shops’ data, and no attempts to disrupt or overload the service.</p>
      </section>
      <section>
        <h2>Availability</h2>
        <p>
          We work to keep DukaanOS available and your data safe, including regular backups, but the service is provided “as is” and may occasionally be unavailable. Sales made
          offline are saved on your device and sync when you’re back online.
        </p>
      </section>
      <section>
        <h2>Liability</h2>
        <p>
          To the extent the law allows, we aren’t liable for indirect losses such as lost profits, or for losses caused by incorrect entries, shared passwords, or approving
          payments that weren’t received.
        </p>
      </section>
      <section>
        <h2>Ending your use</h2>
        <p>
          You can stop using DukaanOS at any time and ask us to delete your shop account. We may suspend accounts that break these terms. Before deletion you can export your
          khata.
        </p>
      </section>
      <section>
        <h2>Changes</h2>
        <p>We may update these terms. We’ll update the date above and, for important changes, show a notice in the app.</p>
      </section>
    </LegalLayout>
  );
}
