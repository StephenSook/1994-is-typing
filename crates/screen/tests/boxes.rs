use screen::{BoxAt, Rows, Screen};
use text::Table;

struct Form {
    letters: [u8; 2000],
    colours: [u8; 2000],
}

impl Form {
    fn new() -> Self {
        Self { letters: [b' '; 2000], colours: [7; 2000] }
    }

    fn write(&mut self, row: usize, col: usize, text: &str) {
        let table = Table::by_name("cp860").expect("Portuguese");
        for (offset, c) in text.chars().enumerate() {
            self.letters[row * 80 + col + offset] = table.byte(c).expect("fits");
        }
    }

    fn paint(&mut self, row: usize, col: usize, width: usize, colour: u8) {
        let start = row * 80 + col;
        self.colours[start..start + width].fill(colour);
    }

    fn boxes(&self) -> Vec<BoxAt> {
        let table = Table::by_name("cp860").expect("Portuguese");
        Screen::from_parts(&self.letters, &self.colours, Rows::R25, (8, 22), &table).expect("screen").boxes()
    }
}

fn field(row: u8, col: u8, len: u8, label: &str, hint: Option<&str>) -> BoxAt {
    BoxAt { row, col, len, label: label.into(), hint: hint.map(String::from) }
}

#[test]
fn finds_12_customer_boxes() {
    // Layout from the customer window. All values are test inputs.
    let mut f = Form::new();
    f.colours.fill(0x37);
    f.write(2, 1, " Clientes       Serviços       Estoque");
    f.paint(2, 0, 80, 0x47);
    f.paint(2, 1, 14, 0x30);
    for r in 6..20 {
        f.paint(r, 9, 62, 7);
        f.write(r, 9, "│");
        f.write(r, 70, "│");
        f.paint(r, 71, 2, 0);
    }
    f.paint(20, 11, 62, 0);
    f.write(6, 9, &format!("┌{} Clientes {}┐", "─".repeat(25), "─".repeat(25)));
    f.write(19, 9, &format!("└{}┘", "─".repeat(60)));
    for (r, label, width, value) in [
        (8, "Codigo", 5, "    1"),
        (9, "Nome", 35, "LOJA TESTE"),
        (10, "Endereco", 45, "RUA TESTE"),
        (11, "Cidade", 20, "CIDADE TESTE"),
        (12, "CEP", 9, "     -   "),
        (13, "U.F", 2, "XX"),
        (14, "Telefone", 14, "(   )   -"),
        (15, "R.G", 13, "   .   .   -"),
        (16, "CIC", 15, "           -"),
        (17, "Nascimento", 8, "  /  /  "),
    ] {
        f.write(r, 10, &format!("{label:.<10}:"));
        f.write(r, 22, value);
        f.paint(r, 22, width, 0x4f);
    }
    f.write(13, 50, "Data:   /  /  ");
    f.paint(13, 56, 8, 0x4f);
    f.write(16, 38, "Participa de Consorcio..: N");
    f.paint(16, 64, 1, 0x4f);
    f.write(22, 3, "<F1>-Espaco de Disco    <F2>-Calculadora");
    f.paint(22, 0, 80, 0x47);
    f.write(23, 0, "Mensagens..:");
    f.paint(23, 0, 80, 0x1f);

    assert_eq!(
        f.boxes(),
        vec![
            field(8, 22, 5, "Codigo", None),
            field(9, 22, 35, "Nome", None),
            field(10, 22, 45, "Endereco", None),
            field(11, 22, 20, "Cidade", None),
            field(12, 22, 9, "CEP", None),
            field(13, 22, 2, "U.F", None),
            field(13, 56, 8, "Data", None),
            field(14, 22, 14, "Telefone", None),
            field(15, 22, 13, "R.G", None),
            field(16, 22, 15, "CIC", None),
            field(16, 64, 1, "Participa de Consorcio", None),
            field(17, 22, 8, "Nascimento", None),
        ]
    );
}

#[test]
fn menu_line_is_not_a_box() {
    let mut f = Form::new();
    f.write(1, 0, "File   Edit   Tools   Help");
    f.paint(1, 6, 6, 0x70);
    f.write(2, 5, "┌─────────────┐");
    f.write(3, 5, "│  Consultar  │");
    f.write(4, 5, "│  Relatório  │");
    f.paint(4, 6, 13, 0x47);
    f.write(5, 5, "└─────────────┘");
    f.paint(23, 0, 80, 0x37);
    f.write(23, 0, "F1 Help   F2 Exit");
    f.write(10, 0, &"_".repeat(80));
    assert!(f.boxes().is_empty());
    f.write(15, 0, "Code: ____");
    assert_eq!(f.boxes(), [field(15, 6, 4, "Code", None)]);
}

#[test]
fn two_boxes_on_one_row() {
    let mut f = Form::new();
    f.write(4, 0, "City: ______  State: [  ] required");
    f.write(5, 0, "Cash...: ..... USD    Due: ___ days");
    assert_eq!(
        f.boxes(),
        [
            field(4, 6, 6, "City", None),
            field(4, 22, 2, "State", Some("required")),
            field(5, 9, 5, "Cash", Some("USD")),
            field(5, 27, 3, "Due", Some("days")),
        ]
    );
}

#[test]
fn box_with_no_gap() {
    let mut f = Form::new();
    f.write(0, 0, "Descrição:AZUL");
    f.paint(0, 10, 4, 0x4f);
    f.write(1, 0, "Fone____");
    f.write(2, 0, "Opção [ ] sim");
    f.write(3, 0, "Code");
    f.paint(3, 4, 5, 0x4e);
    assert_eq!(
        f.boxes(),
        [
            field(0, 10, 4, "Descrição", None),
            field(1, 4, 4, "Fone", None),
            field(2, 7, 1, "Opção", Some("sim")),
            field(3, 4, 5, "Code", None),
        ]
    );
}

#[test]
fn labels_above_two_boxes() {
    let mut f = Form::new();
    f.write(7, 12, "DEPENDENTE Nº 1");
    f.write(7, 44, "DEPENDENTE Nº 2");
    f.paint(8, 10, 24, 0x70);
    f.paint(8, 42, 24, 0x70);
    assert_eq!(f.boxes(), [field(8, 10, 24, "DEPENDENTE Nº 1", None), field(8, 42, 24, "DEPENDENTE Nº 2", None),]);
}

#[test]
fn narrow_box_keeps_whole_label_and_numeric_hint() {
    let mut f = Form::new();
    f.write(5, 2, "Quantity");
    f.write(6, 2, "___ 1-9");
    f.write(8, 0, "Escolha a Opção : Confirmar  Modificar  Abandonar");
    f.paint(8, 18, 9, 0x70);
    f.write(10, 0, "Account:    1234");
    f.paint(10, 8, 10, 0x17);
    f.write(11, 10, &"_".repeat(60));
    assert_eq!(f.boxes(), [field(6, 2, 3, "Quantity", Some("1-9")), field(10, 8, 10, "Account", None),]);
}

#[test]
fn keeps_filled_fields_and_ignores_the_space_between_columns() {
    let mut f = Form::new();
    f.write(1, 0, "City: NORTH   State:  ZZ");
    f.paint(1, 6, 7, 0x47);
    f.paint(1, 22, 2, 0x47);
    f.write(3, 0, "Part     Units");
    f.write(4, 0, "____     ___");
    f.paint(4, 0, 4, 0x47);
    f.paint(4, 9, 3, 0x47);
    f.write(6, 68, "Cost: ");
    f.paint(6, 74, 6, 0x47);
    assert_eq!(
        f.boxes(),
        [
            field(1, 6, 7, "City", None),
            field(1, 22, 2, "State", None),
            field(4, 0, 4, "Part", None),
            field(4, 9, 3, "Units", None),
            field(6, 74, 6, "Cost", None),
        ]
    );
}
