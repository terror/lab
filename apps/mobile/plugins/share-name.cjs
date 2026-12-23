const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = (config) =>
  withDangerousMod(config, [
    'ios',
    async ({ modRequest, ...rest }) => {
      const file = path.join(
        modRequest.platformProjectRoot,
        'expo-sharing-extension',
        'Info.plist'
      );

      const plist = await fs.readFile(file, 'utf8');

      await fs.writeFile(
        file,
        plist.replace(
          /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/,
          (_, start) => start + config.name
        )
      );

      return { modRequest, ...rest };
    },
  ]);
