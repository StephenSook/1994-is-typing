; PRNCATCH.COM: catches what an old program prints and keeps it in memory for our driver.
;
; The emulator throws away what goes to LPT1 and tells the program "time out" when it asks the BIOS for
; a printer. This helper sits between them. It does not touch the old program or any of its files.
;
; It answers:
;   INT 17h, AH = 0, 1, 2 (print a letter, start the printer, are you ready?) for the first printer
;   INT 21h, AH = 05h     (DOS: print one letter; without us the emulator stops with an error here)
;   INT 21h, AH = 40h     (DOS: write to a handle) only when the handle is a printer or a serial port.
;                         DOS itself is asked each time, so writes to files are never touched.
;
; Where the driver finds the bytes: take the segment of interrupt 17h (the word at 0:5Eh). At offset
; 103h there it finds the block below. The letter at place N sits at ring + (N mod 16384).

        cpu     8086
        org     100h

SIZE    equ     16384                   ; must divide 65536, so the two counts may run over
READY   equ     90h                     ; printer status: not busy, chosen, no error
TIMEOUT equ     01h

        jmp     near install            ; 3 bytes, so the block below starts at 103h

magic   db      "1994PRN1"              ; 103h  who we are
size    dw      SIZE                    ; 10Bh
where   dw      ring                    ; 10Dh  offset of the ring in this segment
total   dw      0                       ; 10Fh  letters ever kept, runs over at 65536. Only we write it
taken   dw      0                       ; 111h  letters ever read, runs over at 65536. Only the driver writes it
closed  dw      0                       ; 113h  how many times a printer handle was closed
lost    dw      0                       ; 115h  letters thrown away because nobody emptied the ring
asked   dw      0                       ; 117h  how many times the program asked "are you ready?"

old17   dd      0
old21   dd      0

; Keep the letter in AL. Carry is set when the ring is full.
; The letter goes in before the count moves, so the driver never sees a count without its letter.
keep:   push    bx
        mov     bx, [cs:total]
        sub     bx, [cs:taken]
        cmp     bx, SIZE
        jae     .full
        mov     bx, [cs:total]
        and     bx, SIZE - 1
        mov     [cs:ring + bx], al
        inc     word [cs:total]
        pop     bx
        clc
        ret
.full:  inc     word [cs:lost]
        pop     bx
        stc
        ret

; ---- BIOS printer calls ----
new17:  test    dx, dx                  ; only the first printer
        jnz     .old
        cmp     ah, 2
        ja      .old
        je      .status
        cmp     ah, 0
        jne     .ready
        call    keep
        jnc     .ready
        mov     ah, TIMEOUT             ; full: the program hears the truth and can ask its user
        iret
.status:
        inc     word [cs:asked]
.ready: mov     ah, READY
        iret
.old:   jmp     far [cs:old17]

; ---- DOS calls ----
new21:  cmp     ah, 05h
        je      .letter
        cmp     ah, 40h
        je      .write
        cmp     ah, 3Eh
        je      .close
.old:   jmp     far [cs:old21]

.letter:
        push    ax
        mov     al, dl
        call    keep                    ; this call has no way to report an error, so `lost` counts it
        pop     ax
        iret

.close: call    printer
        jne     .old
        inc     word [cs:closed]
        jmp     .old

.write: call    printer
        jne     .old
        push    si
        push    cx
        mov     si, dx
        jcxz    .done
.next:  mov     al, [si]
        call    keep
        jc      .done
        inc     si
        loop    .next
.done:  mov     ax, si                  ; how many letters went in. Fewer than asked means the ring is full
        sub     ax, dx
        pop     cx
        pop     si
        push    bp
        mov     bp, sp
        and     word [bp + 6], 0FFFEh   ; carry off in the caller's flags: no error
        pop     bp
        iret

; Is handle BX a printer or a serial port? Zero flag set means yes. Changes nothing else.
; DOS answers with bit 7 for a device; bits 0 to 3 mark the keyboard, the screen, NUL and the clock.
printer:
        push    ax
        push    dx
        mov     ax, 4400h
        pushf
        call    far [cs:old21]
        jc      .no
        and     dl, 8Fh
        cmp     dl, 80h
        jmp     .out
.no:    or      ax, 1                   ; clears the zero flag
.out:   pop     dx
        pop     ax
        ret

; ---- from here on the memory is given back or used again as the ring ----
ring:
install:
        mov     ax, 3517h
        int     21h
        cmp     word [es:magic], "19"
        jne     .fresh
        cmp     word [es:magic + 2], "94"
        jne     .fresh
        mov     dx, twice
        mov     ah, 09h
        int     21h
        mov     ax, 4C01h
        int     21h
.fresh: mov     [old17], bx
        mov     [old17 + 2], es
        mov     ax, 3521h
        int     21h
        mov     [old21], bx
        mov     [old21 + 2], es
        mov     dx, new17
        mov     ax, 2517h
        int     21h
        mov     dx, new21
        mov     ax, 2521h
        int     21h
        mov     es, [2Ch]               ; we do not need our copy of the DOS settings
        mov     ah, 49h
        int     21h
        mov     dx, ready
        mov     ah, 09h
        int     21h
        mov     dx, (ring - $$ + 100h + SIZE + 15) / 16
        mov     ax, 3100h               ; stay in memory
        int     21h

ready   db      "Printer ready.", 13, 10, "$"
twice   db      "The printer is already caught.", 13, 10, "$"
