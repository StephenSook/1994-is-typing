import { createRoot } from 'react-dom/client';
import { loadWords } from '../words';
import '../words/rest';
import { Lost } from './Lost';
import './side.css';

// The page is finished without this script, in English. This gives it the words of the reader.
void loadWords().then((words) => {
  words.apply();
  createRoot(document.getElementById('root')!).render(<Lost words={words} />);
});
