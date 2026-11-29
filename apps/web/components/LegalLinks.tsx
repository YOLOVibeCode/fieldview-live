/**
 * One line of Terms and Privacy links for viewer forms.
 */
export function LegalLinks({
  prefix,
  testId = 'legal-links',
}: {
  prefix?: string;
  testId?: string;
}) {
  return (
    <p className="text-xs text-muted-foreground text-center" data-testid={testId}>
      {prefix ? `${prefix} ` : null}
      <a href="/terms" className="underline" data-testid="link-terms">
        Terms of Service
      </a>
      {' '}and{' '}
      <a href="/privacy" className="underline" data-testid="link-privacy">
        Privacy Policy
      </a>
      .
    </p>
  );
}
