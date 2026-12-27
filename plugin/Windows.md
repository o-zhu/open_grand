# Open Grand for Windows x64

[English](#english) · [Français](#français) · [Downloads / Téléchargements](https://github.com/o-zhu/open_grand/releases/tag/v0.2.0-windows-x64) · [SHA-256](https://github.com/o-zhu/open_grand/releases/download/v0.2.0-windows-x64/SHA256SUMS.txt)

## English

Choose **Compatibility** if you’re unsure which ZIP to download. **AVX2** requires a processor with AVX2 support in every CPU mode. Both editions have the same presets and plug-in ID. The binaries are unsigned. Check the ZIP against the SHA-256 list above, then extract it into a new folder.

**To play without a host**, open **Open Grand.exe** and select your audio output and MIDI keyboard in the app’s settings.

**To use the VST3 in a DAW**

1. Close your host. Check `C:\Program Files\Common Files\VST3\` and `%LOCALAPPDATA%\Programs\Common\VST3\` for an existing **Open Grand.vst3**. If you find one, stop. Before switching editions, move the old copy somewhere outside all plug-in scan folders so you can restore it later.
2. Copy the entire **Open Grand.vst3** folder into `C:\Program Files\Common Files\VST3\`. If your host scans the per-user folder above, you can use that instead. Keep just one copy. If Windows asks to merge or replace files, cancel.
3. Reopen your 64-bit host, rescan for plug-ins and load Open Grand on a stereo instrument track. Drag **Afterlight.mid** onto the track to try it.

To uninstall, close your host and remove only the **Open Grand.vst3** folder you copied. Rescan the plug-ins. You can keep using the standalone app or remove its extracted folder separately.

## Français

En cas de doute, choisissez **Compatibility**. L’édition **AVX2** nécessite un processeur compatible avec AVX2, quel que soit le mode CPU. Les deux éditions ont les mêmes préréglages et le même identifiant de plug-in. Les programmes ne sont pas signés. Vérifiez la somme SHA-256 du fichier ZIP à l’aide de la liste ci-dessus, puis décompressez-le dans un nouveau dossier.

**Pour jouer en mode autonome**, ouvrez **Open Grand.exe** et sélectionnez la sortie audio et le clavier MIDI dans les réglages de l’application.

**Pour utiliser le VST3 dans votre logiciel de musique**

1. Fermez le logiciel. Vérifiez si **Open Grand.vst3** se trouve déjà dans `C:\Program Files\Common Files\VST3\` ou `%LOCALAPPDATA%\Programs\Common\VST3\`. Si c’est le cas, arrêtez-vous. Avant de changer d’édition, déplacez l’ancienne version hors des dossiers analysés par le logiciel pour pouvoir la restaurer au besoin.
2. Copiez le dossier **Open Grand.vst3** en entier dans `C:\Program Files\Common Files\VST3\`. Si votre logiciel analyse le dossier de votre compte indiqué ci-dessus, vous pouvez le choisir à la place. Gardez une seule copie. Si Windows propose de fusionner les dossiers ou de remplacer des fichiers, annulez l’opération.
3. Rouvrez votre logiciel 64 bits, relancez la recherche de plug-ins et chargez Open Grand sur une piste d’instrument stéréo. Pour l’essayer, faites glisser **Afterlight.mid** sur cette piste.

Pour désinstaller le plug-in, fermez le logiciel et supprimez uniquement le dossier **Open Grand.vst3** que vous avez copié. Relancez la recherche de plug-ins. Vous pouvez conserver l’application autonome ou supprimer séparément le dossier décompressé.
