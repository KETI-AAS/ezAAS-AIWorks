// The registry-choc theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in registry-choc.settings.json and the generated registry-choc.settings.ts;
// change them with `astryx experimental theme editor set registry-choc ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {registryChocSettings} from './registry-choc.settings';

export const registryChocTheme = defineTheme({
  extends: registryChocSettings,
  name: 'registry-choc',
});
