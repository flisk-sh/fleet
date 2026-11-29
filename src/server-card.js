// The MCP Server Card, so a client or scanner can find the /mcp server from this host's /.well-known.
// Same shape as the cards of pages.flisk.si and citable.flisk.si. The name, version and tools are read from src/mcp.js,
// so the card cannot list a tool the server does not have.
import { SERVER_INFO, TOOLS } from './mcp.js';

// Both paths are in use for the card: byte-identical answers.
export const SERVER_CARD_PATHS = ['/.well-known/mcp-server-card.json', '/.well-known/mcp/server-card.json'];

export function serverCard(origin) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'si.flisk/fleet',
    title: 'Fleet',
    description: 'One API for every agent pod: starts a pod on the cheapest sandbox provider you have a key for, and moves on when one fails.',
    version: SERVER_INFO.version,
    websiteUrl: `${origin}/`,
    remotes: [
      {
        type: 'streamable-http',
        url: `${origin}/mcp`,
        headers: [
          {
            name: 'Authorization',
            description: `A fleet key, sent as "Bearer fleet_...". Create one at ${origin}/console?section=keys. A read-only key may call only the tools marked readOnlyHint.`,
            isRequired: true,
            isSecret: true,
            value: 'Bearer {fleet_key}',
            variables: { fleet_key: { description: 'Your fleet key', isRequired: true, isSecret: true } },
          },
        ],
      },
    ],
    tools: TOOLS.map(({ name, description, annotations }) => ({ name, description, annotations })),
  };
}

export const serverCardJson = (origin) => `${JSON.stringify(serverCard(origin), null, 2)}\n`;
