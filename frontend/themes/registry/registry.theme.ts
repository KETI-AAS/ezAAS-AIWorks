// The registry theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in registry.settings.json and the generated registry.settings.ts;
// change them with `astryx experimental theme editor set registry ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {registrySettings} from './registry.settings';

export const registryTheme = defineTheme({
  extends: registrySettings,
  name: 'registry',
});
