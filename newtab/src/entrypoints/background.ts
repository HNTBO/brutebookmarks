import { startBackground } from '../../../extensions-shared/background';
import { NEW_TAB } from '../../../extensions-shared/profile';

export default defineBackground(() => startBackground(NEW_TAB));
