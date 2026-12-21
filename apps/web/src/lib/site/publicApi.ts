/** The routes anyone may call. Kept apart from the panel's API, which brings Firebase along. */
import { createApi } from '../api/client.ts';

export const publicApi = createApi({ token: async () => null });
