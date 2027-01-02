import { BRIDGE_MATCHES, startBridge } from '../../../extensions-shared/content';
import { NEW_TAB } from '../../../extensions-shared/profile';

export default defineContentScript({
  matches: BRIDGE_MATCHES,
  runAt: 'document_idle',
  main: () => startBridge(NEW_TAB),
});
