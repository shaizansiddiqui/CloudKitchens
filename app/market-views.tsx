export type FeedbackParams = { saved?: string; error?: string };

export function FormFeedback({ saved, error }: FeedbackParams) {
  return <>{saved && <p className="notice" role="status">Your changes were saved.</p>}
    {error && <p className="notice notice-error" role="alert">The change could not be saved. Check your details and try again.</p>}</>;
}
