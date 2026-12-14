// Dev-only stand-in for @forge/bridge: serves data exported by scripts/export-holly-mock.mjs.
let cache;
const get = async () => (cache ||= await (await fetch('./dev/mock-data.json')).json());
export async function invoke(name, payload) {
  const d = await get();
  if (name === 'getHolly') return d.view;
  if (name === 'getBlockDetail') return d.details[payload.block] || {};
  if (name === 'getApproveState') return { approve: { state: 'done' }, weekly: { state: 'done' } };
  return { queued: true };
}
export const router = { navigate: (p) => console.log('navigate', p) };
