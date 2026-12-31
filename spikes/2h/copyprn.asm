; COPYPRN.COM: what an old program does when it prints through DOS: open PRN, write, close.
; It sends IN.TXT to PRN and then writes a copy to OUT.TXT, to show that files are left alone.
        cpu     8086
        org     100h
        mov     ax, 3D00h
        mov     dx, from
        int     21h
        mov     bx, ax
        mov     ah, 3Fh
        mov     cx, 32000
        mov     dx, room
        int     21h
        mov     [n], ax
        mov     ah, 3Eh
        int     21h
        mov     ax, 3D01h
        mov     dx, paper
        call    send
        mov     [sent], ax
        mov     ah, 3Ch
        xor     cx, cx
        mov     dx, copy
        call    send
        mov     dl, 'A'                 ; the shell shows this letter when every byte was taken by PRN
        mov     ax, [sent]
        cmp     ax, [n]
        je      .say
        mov     dl, 'F'                 ; and this one when PRN took fewer: a real program sees an error here
.say:   mov     ah, 2
        int     21h
        ret
send:   int     21h
        mov     bx, ax
        mov     ah, 40h
        mov     cx, [n]
        mov     dx, room
        int     21h
        push    ax
        mov     ah, 3Eh
        int     21h
        pop     ax
        ret
from    db      "IN.TXT", 0
copy    db      "OUT.TXT", 0
paper   db      "PRN", 0
n       dw      0
sent    dw      0
room:
