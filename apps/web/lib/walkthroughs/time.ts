/** "7:00 PM" in the practice team's time zone, the same on the server and in every browser. */
export function practiceTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone })
    .format(new Date(iso))
    .replace(/\u202f/g, ' ');
}
