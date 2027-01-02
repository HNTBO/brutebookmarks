import { BRIDGE_MATCHES, startBridge } from '../../../extensions-shared/content';
import { QUICK_SAVE } from '../../../extensions-shared/profile';

export default defineContentScript({
  matches: BRIDGE_MATCHES,
  runAt: 'document_idle',
  main: () => startBridge(QUICK_SAVE),
});
