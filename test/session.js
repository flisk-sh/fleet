// A signed-in person for the tests: the same cookie that a sign-in through login.flisk.si gives.
import { fliskSession } from '../src/flisk-session.js';

export const auth = fliskSession({ slug: 'fleet', days: 7 });
export const makeSession = (env, login, now = Date.now(), id = 7) => auth.cookie({ PUBLIC_ORIGIN: 'https://fleet.flisk.si', ...env }, { login, id }, now);
