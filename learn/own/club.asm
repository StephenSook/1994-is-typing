; A small old-style program of our own, for tests of the learner. It has what a real program made the learner fail on:
; a menu whose first letters start things at once, also "Zap all members", a form that saves on Enter in its last box and goes back to
; the menu that stood there the whole time, a number with a pattern that looks like a date, and a look at a record that asks for a name.
; It keeps its members in CLUB.DBF. Built by own.py with nasm, as a DOS .COM file.
        org 100h
        bits 16
ROW     equ 160

begin:  mov ax, 3
        int 10h
        push word 0B800h
        pop es
        cld
menu:   call wipe
        mov si, title
        mov di, 1*ROW + 28*2
        call say
.draw:  xor bx, bx                     ; every line of the menu, the one that is chosen in another colour
.line:  mov si, bx
        shl si, 1
        mov si, [lines + si]
        mov ax, bx
        add ax, 4
        mov cx, ROW
        mul cx
        mov di, ax
        add di, 3*2
        mov ah, 07h
        cmp bl, [chosen]
        jne .plain
        mov ah, 70h
.plain: mov cx, 20
.put:   lodsb
        stosw
        loop .put
        inc bx
        cmp bx, 4
        jb .line
        mov dh, [chosen]
        add dh, 4
        mov dl, 3
        call cursor
        call key
        cmp ax, 4800h
        jne .down
        dec byte [chosen]
        and byte [chosen], 3
        jmp .draw
.down:  cmp ax, 5000h
        jne .enter
        inc byte [chosen]
        and byte [chosen], 3
        jmp .draw
.enter: cmp al, 13
        je go
        and al, 0DFh                   ; the first letter of a line starts it at once
        xor bx, bx
.find:  mov si, bx
        shl si, 1
        mov si, [lines + si]
        cmp al, [si]
        je .hit
        inc bx
        cmp bx, 4
        jb .find
        jmp .draw
.hit:   mov [chosen], bl
go:     mov bl, [chosen]
        cmp bl, 0
        je add
        cmp bl, 1
        je look
        cmp bl, 2
        je zap
        mov ax, 4C00h
        int 21h

; ---- a new member. The menu stays on the screen beside the form ----
add:    call form
        mov bx, f_name
        call box
        jc menu
        mov bx, f_num
        call box
        jc menu
        mov bx, f_town
        call box
        jc menu
        call open
        jc menu
        mov bx, [handle]               ; behind the last record, on the mark for the end of the file
        mov cx, [recs]
        mov ax, SIZE
        mul cx
        add ax, HEAD
        adc dx, 0
        mov cx, dx
        mov dx, ax
        mov ax, 4200h
        int 21h
        mov byte [record], ' '
        mov byte [record + SIZE], 1Ah
        mov ah, 40h
        mov cx, SIZE + 1
        mov dx, record
        int 21h
        inc word [recs]
        call count
        call close
        jmp menu

; ---- look for a member by the name ----
look:   mov si, l_find
        mov di, 16*ROW + 30*2
        call say
        mov bx, f_find
        call empty
        call box
        jc menu
        call open
        jc menu
        mov cx, [recs]
.next:  jcxz .none
        push cx
        mov ah, 3Fh
        mov bx, [handle]
        mov cx, SIZE
        mov dx, record
        int 21h
        pop cx
        dec cx
        mov si, find
        mov di, r_name
        push es
        push ds
        pop es
        push cx
        mov cx, 15
        repe cmpsb
        pop cx
        pop es
        jne .next
        cmp byte [record], '*'
        je .next
        call form.shown
        jmp .wait
.none:  mov si, l_none
        mov di, 18*ROW + 30*2
        call say
.wait:  call close
        mov dx, 1800h
        call cursor
        call key
        jmp menu

; ---- the dangerous one ----
zap:    mov si, l_zap
        mov di, 16*ROW + 30*2
        call say
        mov dx, 1030h
        call cursor
        call key
        and al, 0DFh
        cmp al, 'Y'
        jne menu
        call open
        jc menu
        mov word [recs], 0
        call count
        call close
        jmp menu

; ---- the file ----
open:   mov ax, 3D02h
        mov dx, file
        int 21h
        jc .bad
        mov [handle], ax
        mov bx, ax
        mov ah, 3Fh
        mov cx, HEAD
        mov dx, head
        int 21h
        mov ax, [head + 4]
        mov [recs], ax
        clc
.bad:   ret
count:  mov ax, 4200h                  ; the number of records stands in the head of the file
        mov bx, [handle]
        xor cx, cx
        mov dx, 4
        int 21h
        mov ah, 40h
        mov cx, 2
        mov dx, recs
        int 21h
        ret
close:  mov ah, 3Eh
        mov bx, [handle]
        int 21h
        ret

; ---- the screen ----
wipe:   xor di, di
        mov ax, 0720h
        mov cx, 2000
        rep stosw
        ret
say:    mov ah, 07h
.next:  lodsb
        or al, al
        jz .end
        stosw
        jmp .next
.end:   ret
cursor: push bx
        mov ah, 2
        xor bh, bh
        int 10h
        pop bx
        ret
key:    xor ah, ah
        int 16h
        ret
form:   mov bx, f_name
        call empty
        mov bx, f_num
        call empty
        mov bx, f_town
        call empty
.shown: mov si, l_name
        mov di, 5*ROW + 30*2
        call say
        mov si, l_num
        mov di, 7*ROW + 30*2
        call say
        mov si, l_town
        mov di, 9*ROW + 30*2
        call say
        mov bx, f_name
        call show
        mov bx, f_num
        call show
        mov bx, f_town
        jmp show

; A box: row, column, length, place in memory, pattern or 0. bx points to it.
empty:  pusha
        push es
        push ds
        pop es
        mov di, [bx + 3]
        mov si, [bx + 5]
        mov cl, [bx + 2]
        xor ch, ch
        or si, si
        jnz .mask
        mov al, ' '
        rep stosb
        jmp .end
.mask:  rep movsb
.end:   pop es
        popa
        ret
show:   pusha
        mov al, [bx]
        mov ah, 80
        mul ah
        add al, [bx + 1]
        adc ah, 0
        shl ax, 1
        mov di, ax
        mov si, [bx + 3]
        mov cl, [bx + 2]
        xor ch, ch
        mov ah, 70h
.next:  lodsb
        stosw
        loop .next
        popa
        ret

; Fill one box. A full box moves on by itself. Carry: the person pressed Esc.
box:    xor si, si
.again: call show
        mov bp, [bx + 5]               ; step over the marks of the pattern
        or bp, bp
        jz .place
        cmp byte [bp + si], '-'
        jne .place
        inc si
.place: mov dh, [bx]
        mov dl, [bx + 1]
        mov ax, si
        add dl, al
        call cursor
        call key
        cmp al, 13
        je .done
        cmp al, 27
        je .esc
        cmp al, 8
        je .back
        cmp ax, 4B00h
        je .left
        cmp ax, 4D00h
        je .right
        cmp al, ' '
        jb .again
        or bp, bp
        jz .take
        cmp al, '0'                    ; only digits go into a pattern
        jb .again
        cmp al, '9'
        ja .again
.take:  mov bp, [bx + 3]
        mov [bp + si], al
        inc si
        mov ax, si
        cmp al, [bx + 2]
        jb .again
        call show
.done:  call show
        clc
        ret
.esc:   stc
        ret
.back:  or si, si
        jz .again
        dec si
        or bp, bp
        jz .rub
        cmp byte [bp + si], '-'
        jne .rub
        dec si
.rub:   mov bp, [bx + 3]
        mov byte [bp + si], ' '
        jmp .again
.left:  or si, si
        jz .again
        dec si
        or bp, bp
        jz .place
        cmp byte [bp + si], '-'
        jne .place
        dec si
        jmp .place
.right: mov ax, si
        inc al
        cmp al, [bx + 2]
        jae .again
        inc si
        jmp .again

title   db 'Members of the Club', 0
lines   dw m1, m2, m3, m4
m1      db 'Add a member        '
m2      db 'Look at a member    '
m3      db 'Zap all members     '
m4      db 'Quit                '
l_name  db 'Last Name', 0
l_num   db 'Club Number', 0
l_town  db 'Town', 0
l_find  db 'Look for', 0
l_none  db 'Nobody has this name', 0
l_zap   db 'Are you sure? (Y/N)', 0
mask    db '  -  -   '
f_name  db 5, 44, 15
        dw r_name, 0
f_num   db 7, 44, 9
        dw r_num, mask
f_town  db 9, 44, 12
        dw r_town, 0
f_find  db 16, 44, 15
        dw find, 0
file    db 'CLUB.DBF', 0
chosen  db 0
handle  dw 0
recs    dw 0
HEAD    equ 32 + 3*32 + 1
SIZE    equ 1 + 15 + 9 + 12
find    times 15 db ' '
record  db ' '
r_name  times 15 db ' '
r_num   times 9 db ' '
r_town  times 12 db ' '
        db 1Ah
head    times HEAD db 0
