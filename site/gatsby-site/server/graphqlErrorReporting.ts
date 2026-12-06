import { ApolloServerErrorCode } from '@apollo/server/errors';
import { isApiAccessDenialCode, isApiLoginRequired } from './apiAccess';
import { Context } from './interfaces';

/**
 * Query documents the schema cannot run: unparseable, or naming fields and
 * arguments it does not have.
 */
const MALFORMED_QUERY_CODES: unknown[] = [
    ApolloServerErrorCode.GRAPHQL_PARSE_FAILED,
    ApolloServerErrorCode.GRAPHQL_VALIDATION_FAILED,
];

/**
 * Whether a GraphQL error is worth sending to Sentry.
 *
 * API access denials are the expected response to a logged-out or blocked
 * caller, not a fault. Reporting them would bury real errors under the very bot
 * traffic the gate exists to turn away. The volume is still observable: it is
 * counted per account in `customData.api_usage` (SEE: server/apiUsage.ts) and,
 * for callers with no account, in Netlify's own logs.
 *
 * A logged-out caller's malformed query is the same traffic: the gate would
 * refuse it, but GraphQL rejects the query before the gate runs. One script
 * guessing at the schema every hour made most of the API's Sentry events.
 * Malformed queries from logged-in accounts are still reported, since those can
 * come from the site's own pages falling out of step with the schema.
 */
export const shouldReportGraphQLError = (
    error: { extensions?: Record<string, unknown> } | undefined,
    contextValue: Pick<Context, 'user'> | undefined
): boolean => {
    const code = error?.extensions?.code;

    if (isApiAccessDenialCode(code)) {
        return false;
    }

    if (!contextValue?.user && isApiLoginRequired() && MALFORMED_QUERY_CODES.includes(code)) {
        return false;
    }

    return true;
};
