import { APP_MESSAGE_LENGTH } from '@lab/protocol/lengths';

export const appBridge = `(call, send) => ({
  ask: (prompt) => call('ask', { prompt: String(prompt) }),
  send: (text) => send({ type: 'send', text: String(text).slice(0, ${APP_MESSAGE_LENGTH}) }),
  store: {
    delete: async (key) => {
      await call('store.delete', { key: String(key) });
    },
    get: async (key) => {
      const value = await call('store.get', { key: String(key) });
      return typeof value === 'string' ? JSON.parse(value) : null;
    },
    set: async (key, value) => {
      await call('store.set', { key: String(key), value: JSON.stringify(value) ?? 'null' });
    },
  },
})`;

export {
  APP_KIT,
  appClassNames,
  appColors,
  appVariables,
} from '@lab/harness/app-kit';
export {
  type Tweak,
  type TweakValues,
  readTweaks,
  tweakStyle,
} from '@lab/harness/app-tweaks';
