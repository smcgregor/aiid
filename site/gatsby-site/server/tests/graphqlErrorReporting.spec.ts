import { expect, it, describe, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { ApolloServer, ApolloServerPlugin } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { schema } from '../schema';
import * as context from '../context';
import { Context } from '../interfaces';
import { shouldReportGraphQLError } from '../graphqlErrorReporting';
import { getClient, makeRequest, mockAnonymousSession, mockSession, seedFixture } from './utils';

/**
 * Covers which GraphQL errors reach Sentry, using the errors Apollo Server
 * itself raises, so a change in their codes would show up here.
 * SEE: server/graphqlErrorReporting.ts, netlify/functions/graphql.ts
 */
describe('GraphQL error reporting', () => {
    let server: ApolloServer<Context>, url: string;

    const reported: string[] = [];

    // The same decision the Netlify lambda's Sentry plugin makes, recording
    // what would have been sent instead of sending it.
    const recordingPlugin: ApolloServerPlugin<Context> = {
        async requestDidStart() {
            return {
                async didEncounterErrors(requestContext) {
                    requestContext.errors.forEach((error) => {
                        if (shouldReportGraphQLError(error, requestContext.contextValue)) {
                            reported.push(error.message);
                        }
                    });
                },
            };
        },
    };

    beforeAll(async () => {
        const client = getClient();

        server = new ApolloServer<Context>({ schema, plugins: [recordingPlugin] });

        ({ url } = await startStandaloneServer(server, {
            context: ({ req }) => context.context({ req, client }),
            listen: { port: 0 },
        }));

        await seedFixture({
            customData: {
                users: [{ userId: 'subscriber1', roles: ['subscriber'], first_name: 'Sub', last_name: 'One' }],
            },
        });
    });

    afterAll(async () => {
        await server?.stop();
    });

    beforeEach(() => {
        reported.length = 0;
    });

    // Queries a script sent every hour, guessing at the schema. SEE: Sentry AIID-H4, AIID-H5
    const guessedQueries = [
        '{ incidentsList { incident_id title date description } }',
        '{ incidents(pageSize: 200) { incident_id title date description } }',
    ];

    it('Does not report malformed queries from logged-out callers', async () => {
        mockAnonymousSession();

        for (const query of [...guessedQueries, '{ incidents( }']) {
            const response = await makeRequest(url, { query });

            expect(response.statusCode).toBe(400);
        }

        expect(reported).toEqual([]);
    });

    it('Does not report the login required denial', async () => {
        mockAnonymousSession();

        const response = await makeRequest(url, { query: '{ incidents { incident_id } }' });

        expect(response.body.errors[0].extensions.code).toBe('API_LOGIN_REQUIRED');
        expect(reported).toEqual([]);
    });

    it('Reports malformed queries from logged-in accounts', async () => {
        mockSession('subscriber1');

        const response = await makeRequest(url, { query: guessedQueries[0] });

        expect(response.statusCode).toBe(400);
        expect(reported).toEqual([response.body.errors[0].message]);
    });

    it('Reports invalid variables from logged-out callers', async () => {
        mockAnonymousSession();

        const response = await makeRequest(url, {
            query: 'query ($incident_id: Int!) { incident(filter: { incident_id: { EQ: $incident_id } }) { incident_id } }',
            variables: { incident_id: { EQ: 1 } },
        });

        expect(response.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        expect(reported).toEqual([response.body.errors[0].message]);
    });
});
