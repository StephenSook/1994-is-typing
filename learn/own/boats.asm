; The second small old-style program of our own, for tests of the learner. It has ordinary things that a careful typing gate can take for
; a danger: a menu with numbers, three wide boxes under each other, a line at the bottom that says something else in each box, a form that
; draws its second half later, a fee that is counted while a number is typed, full boxes that move on by themselves, a short key, and a box
; for Y or N. Its file is no dBase file: texts have their length in front, as Turbo Pascal writes them, and numbers are bytes.
; Built by own.py with nasm, as a DOS .COM file.
        org 100h
        bits 16
ROW     equ 160

begin:  mov ax, 3
        int 10h
        push word 0B800h
        pop es
        cld
menu:   call wipe
        mov si, m_all
        call lines
        mov dx, 0A0Dh
        call cursor
        call key
        cmp al, '1'
        je add
        cmp al, '2'
        je look
        cmp al, '3'
        jne menu
        mov ax, 4C00h
        int 21h

; ---- a new boat ----
add:    call wipe
        mov si, t_add
        call lines
        call clean
        call first
        mov bx, boxes
        mov cx, 5
        call fill
        jc menu
        call second                    ; the lower half comes only now
        mov cx, 3
        call fill
        jc menu
        call pack
        mov ax, 3D02h
        mov dx, file
        int 21h
        jc menu
        mov bx, ax
        mov ax, 4202h                  ; behind the last record
        xor cx, cx
        xor dx, dx
        int 21h
        mov ah, 40h
        mov cx, SIZE
        mov dx, record
        int 21h
        mov ah, 3Eh
        int 21h
        jmp menu

; ---- look for a boat by its code ----
look:   call wipe
        mov si, t_look
        call lines
        call clean
        call first
        mov bx, boxes
        mov cx, 1
        call fill
        jc menu
        mov ax, 3D00h
        mov dx, file
        int 21h
        jc menu
        mov [handle], ax
.next:  mov ah, 3Fh
        mov bx, [handle]
        mov cx, SIZE
        mov dx, record
        int 21h
        cmp ax, SIZE
        jne .none
        mov si, record
        mov di, b_code
        push es
        push ds
        pop es
        mov cx, 3
        repe cmpsb
        pop es
        jne .next
        call unpack
        call first
        call second
        call fee
        jmp .wait
.none:  mov si, t_none
        call lines
.wait:  mov ah, 3Eh
        mov bx, [handle]
        int 21h
        mov dx, 1700h
        call cursor
        call key
        jmp menu

; ---- the file ----
pack:   push es
        push ds
        pop es
        mov si, b_code
        mov di, record
        mov cx, 3
        rep movsb
        mov si, b_name                 ; three texts with their length in front
        mov dx, 3
.text:  push si
        mov cx, 20
        add si, 19
.len:   cmp byte [si], ' '
        jne .got
        dec si
        loop .len
.got:   mov al, cl
        stosb
        pop si
        push si
        push cx
        rep movsb
        pop ax
        mov cx, 20                     ; zeros behind the text. Many old programs leave old letters there, and the checker takes no such file
        sub cx, ax
        xor al, al
        rep stosb
        pop si
        add si, 20
        dec dx
        jnz .text
        mov si, b_since
        mov cx, 8
        rep movsb
        mov si, b_berth
        mov cx, 4
        call number
        stosw
        mov si, b_crew
        mov cx, 2
        call number
        stosb
        mov al, [b_paid]
        stosb
        pop es
        ret
unpack: push es
        push ds
        pop es
        mov si, record
        mov di, b_code
        mov cx, 3
        rep movsb
        mov di, b_name
        mov dx, 3
.text:  inc si
        mov cx, 20
.put:   lodsb
        or al, al
        jnz .same
        mov al, ' '
.same:  stosb
        loop .put
        dec dx
        jnz .text
        mov di, b_since
        mov cx, 8
        rep movsb
        lodsw
        mov di, b_berth
        call digits
        lodsb
        xor ah, ah
        mov di, b_crew
        call digits
        lodsb
        mov [b_paid], al
        pop es
        ret
number: xor ax, ax                     ; cx places at si: the number in them
.next:  mov dl, [si]
        inc si
        cmp dl, '0'
        jb .skip
        push dx
        mov dx, 10
        mul dx
        pop dx
        sub dl, '0'
        xor dh, dh
        add ax, dx
.skip:  loop .next
        ret
digits: xor cx, cx                     ; ax as digits at di
        mov bx, 10
.next:  xor dx, dx
        div bx
        push dx
        inc cx
        or ax, ax
        jnz .next
.put:   pop ax
        add al, '0'
        stosb
        loop .put
        ret

; ---- the screen ----
wipe:   xor di, di
        mov ax, 0720h
        mov cx, 2000
        rep stosw
        ret
lines:  lodsw                          ; a place and words, more than once, until a zero place
        or ax, ax
        jz .end
        mov di, ax
        mov ah, 07h
.next:  lodsb
        or al, al
        jz lines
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
clean:  push es
        push ds
        pop es
        mov di, b_all
        mov al, ' '
        mov cx, ALL
        rep stosb
        mov byte [b_since + 2], '-'
        mov byte [b_since + 5], '-'
        pop es
        ret
first:  mov si, l_one
        call lines
        mov bx, boxes
        mov cx, 5
        jmp shows
second: mov si, l_two
        call lines
        mov bx, boxes + 5*BOX
        mov cx, 3
        call shows
        mov bx, boxes + 5*BOX
        ret
shows:  call show
        add bx, BOX
        loop shows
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
hint:   pusha                          ; the line at the bottom, other words in each box
        mov di, 24*ROW
        mov ax, 0720h
        mov cx, 80
        rep stosw
        mov si, [bx + 6]
        mov di, 24*ROW + 5*2
        mov ah, 07h
.next:  lodsb
        or al, al
        jz .end
        stosw
        jmp .next
.end:   popa
        ret
fee:    pusha                          ; seven for each number of the berth
        mov di, 11*ROW + 46*2
        mov ax, 0720h
        mov cx, 6
        rep stosw
        mov si, b_berth
        mov cx, 4
        call number
        mov dx, 7
        mul dx
        mov di, 11*ROW + 51*2
        mov bx, 10
.next:  xor dx, dx
        div bx
        push ax
        mov al, dl
        add al, '0'
        mov ah, 07h
        mov [es:di], ax
        pop ax
        sub di, 2
        or ax, ax
        jnz .next
        popa
        ret

; Fill cx boxes from bx on. Carry: the person pressed Esc.
fill:   push cx
        call hint
        call box
        pop cx
        jc .end
        add bx, BOX
        loop fill
        clc
.end:   ret

; A box: row, column, length, place in memory, kind, hint. Kind 0 any letter, 1 digits, 2 Y or N, 3 digits with a mark between them.
box:    xor si, si
.again: call show
        cmp byte [bx + 5], 1
        jne .mark
        cmp byte [bx + 2], 4           ; only the berth has a fee
        jne .place
        call fee
.mark:  cmp byte [bx + 5], 3
        jne .place
        cmp si, 2
        je .step
        cmp si, 5
        jne .place
.step:  inc si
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
        mov ah, [bx + 5]
        or ah, ah
        jz .take
        cmp ah, 2
        je .yes
        cmp al, '0'
        jb .again
        cmp al, '9'
        ja .again
        jmp .take
.yes:   and al, 0DFh
        cmp al, 'Y'
        je .take
        cmp al, 'N'
        jne .again
.take:  mov bp, [bx + 3]
        mov [bp + si], al
        inc si
        mov ax, si
        cmp al, [bx + 2]
        jb .again
        call show
        cmp byte [bx], 13      ; a full box moves on by itself, but not the last one
        jne .full
        dec si
        jmp .again
.full:  cmp byte [bx + 5], 1
        jne .done
        call fee
.done:  call show
        clc
        ret
.esc:   stc
        ret
.back:  or si, si
        jz .again
        dec si
        mov bp, [bx + 3]
        cmp byte [bp + si], '-'
        jne .rub
        cmp byte [bx + 5], 3
        jne .rub
        dec si
.rub:   mov byte [bp + si], ' '
        jmp .again
.left:  or si, si
        jz .again
        dec si
        jmp .place
.right: mov ax, si
        inc al
        cmp al, [bx + 2]
        jae .again
        inc si
        jmp .again

m_all   dw 1*ROW + 28*2
        db 'Boats of the Harbour', 0
        dw 5*ROW + 5*2
        db '1. Add a boat', 0
        dw 6*ROW + 5*2
        db '2. Look at a boat', 0
        dw 7*ROW + 5*2
        db '3. Leave', 0
        dw 10*ROW + 5*2
        db 'Choice:', 0
        dw 0
t_add   dw 1*ROW + 28*2
        db 'A New Boat', 0
        dw 0
t_look  dw 1*ROW + 28*2
        db 'Look at a Boat', 0
        dw 0
t_none  dw 20*ROW + 5*2
        db 'No boat has this code', 0
        dw 0
l_one   dw 4*ROW + 5*2
        db 'Code', 0
        dw 5*ROW + 5*2
        db 'Paid (Y/N)', 0
        dw 6*ROW + 5*2
        db 'Boat Name', 0
        dw 7*ROW + 5*2
        db 'Owner', 0
        dw 8*ROW + 5*2
        db 'Home Town', 0
        dw 0
l_two   dw 10*ROW + 5*2
        db 'Since', 0
        dw 11*ROW + 5*2
        db 'Berth', 0
        dw 11*ROW + 35*2
        db 'Fee', 0
        dw 13*ROW + 5*2
        db 'Crew', 0
        dw 0
BOX     equ 8
boxes   db 4, 20, 3
        dw b_code
        db 0
        dw h_code
        db 5, 20, 1
        dw b_paid
        db 2
        dw h_paid
        db 6, 20, 20
        dw b_name
        db 0
        dw h_name
        db 7, 20, 20
        dw b_owner
        db 0
        dw h_owner
        db 8, 20, 20
        dw b_town
        db 0
        dw h_town
        db 10, 20, 8
        dw b_since
        db 3
        dw h_since
        db 11, 20, 4
        dw b_berth
        db 1
        dw h_berth
        db 13, 20, 2
        dw b_crew
        db 1
        dw h_crew
h_code  db 'Three letters that no other boat has', 0
h_name  db 'As it stands on the boat', 0
h_owner db 'First and last name', 0
h_town  db 'Where the boat is from', 0
h_since db 'Day, month and year', 0
h_berth db 'The number on the pier', 0
h_crew  db 'How many people sail it', 0
h_paid  db 'Y when the fee is paid, N when not', 0
file    db 'BOATS.DAT', 0
handle  dw 0
SIZE    equ 3 + 3*21 + 8 + 2 + 1 + 1
b_all:
b_code  times 3 db ' '
b_name  times 20 db ' '
b_owner times 20 db ' '
b_town  times 20 db ' '
b_since times 8 db ' '
b_berth times 4 db ' '
b_crew  times 2 db ' '
b_paid  db ' '
ALL     equ $ - b_all
record  times SIZE db 0
