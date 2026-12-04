import Link from "next/link";
import Image from "next/image";
import { signIn } from "../catalogue/actions";
import { InterfaceIcon } from "../interface-icon";
import { brand } from "../marketplace";
import { SubmitButton } from "../submit-button";
import { startSocialSignIn } from "./actions";
import { oauthProviders } from "./oauth";
import { providerIcons } from "./provider-icons";
import { PhoneForm } from "./phone-form";
import { AccountForm } from "./account-form";
import { accountUrl, authDestination, kitchenDestination } from "./destination";
import { PasswordField } from "./password-field";
import "./account.css";

const modes = {
  signup: { title: "Create a student account", submit: "Create account" },
  resend: { title: "Request a verification code", submit: "Send verification code" },
  verify: { title: "Verify your email", submit: "Verify and sign in" },
  recover: { title: "Recover your account", submit: "Send reset code" },
  reset: { title: "Choose a new password", submit: "Save password and sign in" },
} as const;

const resources = [
  { icon: "clock", title: "How pickup works", description: "Find your meal and choose a pickup window.", href: "/how-it-works" },
  { icon: "pin", title: "Kitchens around AMU", description: "Browse local kitchens and their menus.", href: "/kitchens" },
  { icon: "orders", title: "Help with your account", description: "Get help with sign-in or bookings.", href: "/help" },
] as const;

export type AccountParams = { mode?: string; next?: string; error?: string; sent?: string };

export function AccountScreen({ params }: { params: AccountParams }) {
  const destination = authDestination(params.next, "/explore");
  const owner = kitchenDestination(destination);
  const mode = params.mode && Object.hasOwn(modes, params.mode) ? params.mode as keyof typeof modes : null;
  const phone = params.mode === "phone";
  const localAuth = process.env.NODE_ENV === "development"
    && /^http:\/\/(127\.0\.0\.1|localhost):54321\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const title = phone ? "Sign in with your mobile number" : mode === "signup" && owner ? "Create a kitchen owner account" : mode ? modes[mode].title : "Welcome back";

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <aside className="auth-story" aria-label="Campus dining">
          <div>
            <p className="auth-campus"><InterfaceIcon name="pin" /> AMU Campus Dining</p>
            <p className="auth-story-title">Authentic ghar ka khana, <em>close to campus.</em></p>
          </div>
          <div className="auth-story-media">
            <figure className="auth-meal-photo">
              <div className="auth-meal-image"><Image src="/food/home-thali.webp" alt="A thali with dal, rice, chapati and vegetables" fill sizes="(max-width: 800px) 1px, 350px" /></div>
              <figcaption>
                <span className="auth-meal-marker"><InterfaceIcon name="pin" /></span>
                <div><strong>Bab-e-Syed, Aligarh</strong><span>Home-style meals near AMU</span></div>
              </figcaption>
            </figure>
            <Link className="auth-discover" href="/explore"><InterfaceIcon name="search" /> Explore campus meals <InterfaceIcon name="arrow" /></Link>
          </div>
          <p className="auth-story-note" lang="ur">علی گڑھ کی تہذیب، گھر کا ذائقہ</p>
        </aside>

        <div className="auth-panel">
          <header className="auth-heading">
            <div className="auth-heading-top"><span>{owner ? "Kitchen owner portal" : "AMU campus dining portal"}</span><span lang="ur">خوش آمدید</span></div>
            <h1>{title}</h1>
            {phone && <p>We’ll text you a one-time code.</p>}
            {!mode && !phone && <p>{owner ? "Sign in to register a kitchen or manage your daily menus and pickup orders." : "Sign in to find home-cooked meals near your hostel and manage your pickups."}</p>}
            {mode === "signup" && <p>Use an email address you can access. We’ll send a code to verify your account.</p>}
          </header>
          {(!mode && !phone || mode === "signup") && <nav className="auth-types" aria-label="Account type">
            <Link href={accountUrl(mode ?? "signin", owner ? "/explore" : destination)} aria-current={owner ? undefined : "page"}><InterfaceIcon name="profile" /> AMU Student</Link>
            <Link href={accountUrl(mode ?? "signin", owner ? destination : "/kitchen")} aria-current={owner ? "page" : undefined}><InterfaceIcon name="kitchen" /> Kitchen Owner</Link>
          </nav>}
          {params.error && <p className="notice notice-error" role="alert">{params.error}</p>}
          {params.sent === "1" && <p className="notice" role="status">
            {mode === "reset" ? "If the address has an account, check your inbox for a reset code." : "Check your inbox for your verification code."}
            {localAuth && <> <a href="http://127.0.0.1:54324/" target="_blank" rel="noreferrer">Open local Mailpit</a>.</>}
          </p>}

          {!phone && (!mode || mode === "signup") && <>
            <form className="auth-providers" aria-label="Social sign-in" action={startSocialSignIn}>
              <input type="hidden" name="next" value={destination} />
              {(Object.keys(oauthProviders) as Array<keyof typeof oauthProviders>).map(provider => <SubmitButton key={provider}
                className="secondary-button" name="provider" value={provider} aria-label={`Continue with ${oauthProviders[provider]}`}>{providerIcons[provider]} {oauthProviders[provider]}</SubmitButton>)}
            </form>
            <Link className="auth-phone-link" href={accountUrl("phone", destination)}>Continue with mobile number</Link>
            <p className="auth-divider">Or continue with email</p>
          </>}

          {phone ? <PhoneForm destination={destination} /> : mode ? <AccountForm key={mode} mode={mode} destination={destination} submit={modes[mode].submit} /> :
            <form className="auth-form" action={signIn}>
              <input type="hidden" name="return_to" value={destination} />
              <input type="hidden" name="retry_at" value="auth" />
              <label className="auth-field">Email address<input type="email" name="email" autoComplete="username" placeholder={owner ? "you@example.com" : "you@myamu.ac.in"} required /></label>
              <PasswordField />
              <div className="auth-form-links">
                <Link href={accountUrl("recover", destination)}>Forgot password?</Link>
                <Link href={accountUrl("verify", destination)}>Verify email with a code</Link>
              </div>
              <SubmitButton className="auth-submit">Sign in to {brand.name} <InterfaceIcon name="arrow" /></SubmitButton>
            </form>}
          <nav className="auth-account-links" aria-label="Account help">
            {!mode && !phone ? <>
              <p>New to {brand.name}? <Link href={accountUrl("signup", destination)}>{owner ? "Create a kitchen owner account" : "Create a student account"}</Link></p>
              {!owner && <Link href="/partner">Register your kitchen</Link>}
            </> : <>
              <Link href={accountUrl("signin", destination)}>Back to sign in</Link>
              {mode === "verify" && <Link href={accountUrl("resend", destination)}>Request a new code</Link>}
              {mode === "reset" && <Link href={accountUrl("recover", destination)}>Request a new code</Link>}
              {mode === "signup" && <Link href={accountUrl("verify", destination)}>I have a verification code</Link>}
            </>}
          </nav>
        </div>
      </div>

      <nav className="auth-resources" aria-label="Campus dining resources">
        {resources.map(({ icon, title, description, href }) => <Link key={href} href={href}>
          <span className="auth-resource-icon"><InterfaceIcon name={icon} /></span>
          <span><strong>{title}</strong><small>{description}</small></span>
        </Link>)}
      </nav>
    </main>
  );
}
