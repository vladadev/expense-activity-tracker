import { Directory } from 'expo-file-system';

// Android's own folder window names its refusal after the class it throws; the
// words are there for a build in which that name was shortened.
const gaveUp = (err) => /PICKER_CANCELLED/.test(err?.code || '') || /cancelled by the user/i.test(err?.message || '');

// Android does not write over a file that is there: the new one is called
// "name (1).txt". Its address says so, except in folders that are not on the
// phone itself, where the address is a number.
function nameIn(uri, asked) {
  try {
    const name = decodeURIComponent(uri).split(/[/:]/).pop();
    return name.endsWith('.txt') ? name : asked;
  } catch {
    return asked;
  }
}

// Asks for a folder and puts a text file into it. The name the file got, or
// false when the person closed the folder window; throws when it could not be
// written.
//
// Part of what the installed app already has, so it needs no new installation:
// the version is pinned in package.json to the one inside it.
export async function saveTextFile(name, text) {
  let folder;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (err) {
    if (gaveUp(err)) return false;
    throw err;
  }
  const file = folder.createFile(name, 'text/plain');
  file.write(text);
  // What is saved here is shown once and never again, so it is read back
  // before anybody is told that they have it.
  if (file.textSync() !== text) throw new Error('The saved file does not hold what was written');
  return nameIn(file.uri, name);
}
