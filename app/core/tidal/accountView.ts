const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dateText = (time: number) => {
    const date = new Date(time);
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

/** "Valid until" of the Account page: the date and what is left of the subscription. */
export function validUntilText(validUntil: number | undefined, now: number): string {
    if (validUntil === undefined) {
        return 'Not reported';
    }
    if (validUntil < now) {
        return `Ended on ${dateText(validUntil)}`;
    }
    const days = Math.floor((validUntil - now) / DAY_MS);
    return `${dateText(validUntil)} · ${days === 0 ? 'Ends today' : `${days} ${days === 1 ? 'day' : 'days'} left`}`;
}

/** TidalSwift prints the raw `offlineGracePeriod`; it is a number of days. */
export function graceText(days: number | undefined): string | undefined {
    return days ? `${days} ${days === 1 ? 'day' : 'days'}` : undefined;
}
