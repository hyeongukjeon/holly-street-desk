// Creates the "Holly Street Desk" Confluence space (key HOLLY) on the demo site if it does not exist.
import { api } from './env.mjs';
const KEY = 'HOLLY';
let space = (await api('GET', `/wiki/api/v2/spaces?keys=${KEY}`)).results[0];
if (!space) {
  try {
    space = await api('POST', '/wiki/api/v2/spaces', { name: 'Holly Street Desk', key: KEY, description: { value: 'Urban patterns and weekly fix orders for the street team.', representation: 'plain' } });
  } catch (e) {
    console.log('v2 create failed, trying v1:', e.message.slice(0, 200));
    space = await api('POST', '/wiki/rest/api/space', { key: KEY, name: 'Holly Street Desk', description: { plain: { value: 'Urban patterns and weekly fix orders for the street team.', representation: 'plain' } } });
  }
}
console.log('space', space.id, space.key, space.homepageId || '');
