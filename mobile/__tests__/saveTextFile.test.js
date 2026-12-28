import { Directory } from 'expo-file-system';
import { saveTextFile } from '../src/utils/saveTextFile';

jest.mock('expo-file-system', () => ({ Directory: { pickDirectoryAsync: jest.fn() } }));

// Only the phone's own part is made up: the folder that was chosen.
const DOCUMENTS = 'content://com.android.externalstorage.documents/tree/primary%3ADocuments/document/primary%3ADocuments%2F';
function folder({ keeps = (text) => text, uri = (name) => DOCUMENTS + encodeURIComponent(name) } = {}) {
  const files = {};
  Directory.pickDirectoryAsync.mockResolvedValue({
    createFile: (name, kind) => {
      files[name] = { kind, text: '' };
      return { uri: uri(name), write: (text) => { files[name].text = keeps(text); }, textSync: () => files[name].text };
    },
  });
  return files;
}

test('writes the text into the chosen folder, under the given name', async () => {
  const files = folder();
  expect(await saveTextFile('kodovi.txt', 'čšž K7QX4')).toBe('kodovi.txt');
  expect(files).toEqual({ 'kodovi.txt': { kind: 'text/plain', text: 'čšž K7QX4' } });
});

// Android does not write over a file: the new one gets a number. Saying the
// name that was asked for would send the person to the old codes.
test('says the name the file really got', async () => {
  folder({ uri: () => `${DOCUMENTS}moji%20kodovi%20(1).txt` });
  expect(await saveTextFile('moji kodovi.txt', 'x')).toBe('moji kodovi (1).txt');
  folder({ uri: () => 'content://com.android.externalstorage.documents/tree/1A2B-3C4D%3A/document/1A2B-3C4D%3Akodovi%20(2).txt' });
  expect(await saveTextFile('kodovi.txt', 'x')).toBe('kodovi (2).txt');
});

test('an address that does not hold the name leaves the one that was asked for', async () => {
  folder({ uri: () => 'content://com.google.android.apps.docs.storage/tree/acc%3D1/document/acc%3D1%3Bdoc%3Dencoded%3Dx9' });
  expect(await saveTextFile('kodovi.txt', 'x')).toBe('kodovi.txt');
  folder({ uri: () => 'content://x/100%.txt' });
  expect(await saveTextFile('kodovi.txt', 'x')).toBe('kodovi.txt');
});

test('giving up on the folder is not a failure', async () => {
  Directory.pickDirectoryAsync.mockRejectedValue(Object.assign(new Error('The file picker was cancelled by the user'), { code: 'ERR_PICKER_CANCELLED' }));
  expect(await saveTextFile('kodovi.txt', 'x')).toBe(false);
});

test('anything else is, also a file that does not hold what was written', async () => {
  Directory.pickDirectoryAsync.mockRejectedValue(new Error('no permission'));
  await expect(saveTextFile('kodovi.txt', 'x')).rejects.toThrow('no permission');
  folder({ keeps: () => '' });
  await expect(saveTextFile('kodovi.txt', 'x')).rejects.toThrow();
});
