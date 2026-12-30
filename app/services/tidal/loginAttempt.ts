import { TidalLoginError } from '~/sources/tidal/auth';

const CALLBACK_PREFIX = 'tidal://login/auth';

/** One pending browser login: keeps the PKCE verifier and waits for the `tidal://login/auth` callback. */
export class LoginAttempt {
    readonly result: Promise<string>;
    private settle?: { resolve(url: string): void; reject(error: Error): void };
    private timeout?: ReturnType<typeof setTimeout>;

    constructor(
        readonly verifier: string,
        timeoutMs: number
    ) {
        this.result = new Promise<string>((resolve, reject) => {
            this.settle = { resolve, reject };
        });
        this.result.catch(() => undefined);
        this.timeout = setTimeout(() => this.fail(new TidalLoginError('Login timed out, try again', 'timeout')), timeoutMs);
    }

    /** False when the url is not this login's callback or the attempt is already over. */
    receive(url: string): boolean {
        if (!this.settle || !url.toLowerCase().startsWith(CALLBACK_PREFIX)) {
            return false;
        }
        const { resolve } = this.settle;
        this.finish();
        resolve(url);
        return true;
    }

    cancel() {
        this.fail(new TidalLoginError('Login cancelled', 'cancelled'));
    }

    fail(error: Error) {
        const settle = this.settle;
        this.finish();
        settle?.reject(error);
    }

    private finish() {
        clearTimeout(this.timeout);
        this.settle = undefined;
    }
}
