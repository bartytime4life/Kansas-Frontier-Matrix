import { localDataRuntime } from '../../../server/local-data.mjs';
import { createResearchRecordsReader } from '../../../server/record-research.mjs';

export const dynamic = 'force-dynamic';
const reader = createResearchRecordsReader({ archiveRead: (request: Request) => localDataRuntime()(request) });
export async function GET(request: Request) { return reader(request); }
