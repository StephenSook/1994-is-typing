import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';

interface Props { title: string; note: string; choose: string; folder?: boolean; onFiles: (list: FileList) => void; onDrop: (data: DataTransfer) => void; children: ReactNode; more?: ReactNode }

/** One place to drop into, which is also a normal button. */
export function Drop({ title, note, choose, folder, onFiles, onDrop, children, more }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drag = (inside: boolean) => (e: DragEvent) => { e.preventDefault(); setOver(inside); };
  return (
    <div className="drop" data-over={over || undefined} onDragOver={drag(true)} onDragLeave={drag(false)} onDrop={(e) => { drag(false)(e); onDrop(e.dataTransfer); }}>
      <h2 id={id}>{title}</h2>
      <p id={`${id}n`}>{note}</p>
      <button type="button" aria-describedby={`${id} ${id}n`} onClick={() => input.current?.click()}>{choose}</button>
      <input ref={input} type="file" hidden {...(folder ? { webkitdirectory: '' } : { accept: '.txt,.asc,.prn,.bin,.scr,text/plain' })}
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
      <div className="said" role="status">{children}</div>
      {more}
    </div>
  );
}
