import { expect, it, describe, beforeAll, beforeEach } from '@jest/globals';
import * as Sentry from '@sentry/aws-serverless';
import { SENTRY_IGNORED_ERRORS } from '../../src/utils/sentryIgnoredErrors';

/**
 * Runs the browser's ignored-error list through Sentry's own event filter, so
 * the test fails if a pattern stops matching the message Sentry records.
 * SEE: src/utils/sentryIgnoredErrors.ts
 */
describe('Sentry ignored errors', () => {
    const sent: unknown[] = [];

    beforeAll(() => {
        Sentry.init({
            dsn: 'https://public@sentry.example.com/1',
            defaultIntegrations: false,
            integrations: [Sentry.eventFiltersIntegration()],
            ignoreErrors: SENTRY_IGNORED_ERRORS,
            transport: () => ({
                send: async (envelope) => {
                    // Keep only events; Sentry also sends a report counting the
                    // events it dropped.
                    const [, items] = envelope;

                    sent.push(...items.filter(([header]) => header.type === 'event'));

                    return {};
                },
                flush: async () => true,
            }),
        });
    });

    beforeEach(() => {
        sent.length = 0;
    });

    const capture = async (type: string, value: string) => {
        Sentry.captureEvent({ exception: { values: [{ type, value }] } });
        await Sentry.flush(2000);
    };

    it('Drops the link scanner rejection', async () => {
        // As recorded by Sentry. SEE: Sentry AIID-3D
        await capture(
            'UnhandledRejection',
            'Non-Error promise rejection captured with value: Object Not Found Matching Id:2, MethodName:update, ParamCount:4'
        );

        expect(sent).toHaveLength(0);
    });

    it('Keeps other errors', async () => {
        await capture('TypeError', "Cannot read properties of undefined (reading 'submitters')");

        expect(sent).toHaveLength(1);
    });
});
