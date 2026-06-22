"""
Marketing As Art — Report Template Generator (v2)
==================================================
Generates:  marketing_as_art_template.docx

Design spec
-----------
• Page 1 (Cover)  — Full dark-navy background, gold title, white tagline,
                    background brand image, 3-column banner (name|logo|class),
                    6 clickable social-media icon buttons.
• Page 2+ (Body)  — Dark-navy header banner (name | LOGO | classification),
                    dark-navy footer banner (website | text | email),
                    white content area with Calibri body text.
• Last page (Back)— Same layout as cover but uses PAGE2_BG image.

Usage:  python make_template.py
"""

import os
import docx
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

# ══════════════════════════════════════════════════════════════════════════════
# ASSET PATHS
# ══════════════════════════════════════════════════════════════════════════════
LOGO_PATH = r"C:\Users\Momok\Desktop\Claude updates\visual content\logo.jpg"
PAGE1_BG  = r"C:\Users\Momok\Desktop\Claude updates\visual content\page1.jpg"
PAGE2_BG  = r"C:\Users\Momok\Desktop\Claude updates\visual content\page2.jpg"

print("Verifying assets …")
for label, path in [("Logo", LOGO_PATH), ("Cover BG", PAGE1_BG), ("Back BG", PAGE2_BG)]:
    found = os.path.exists(path)
    print(f"  {'[FOUND]' if found else '[MISSING]'}  {label}: {path}")

# ══════════════════════════════════════════════════════════════════════════════
# BRAND PALETTE & FONTS
# ══════════════════════════════════════════════════════════════════════════════
NAVY_HEX  = "1A1A2E"
GOLD_HEX  = "C9A84C"
WHITE_HEX = "FFFFFF"
DARK_HEX  = "0D0D0D"
GREY_HEX  = "7F8C8D"

NAVY_RGB  = RGBColor(0x1A, 0x1A, 0x2E)
GOLD_RGB  = RGBColor(0xC9, 0xA8, 0x4C)
WHITE_RGB = RGBColor(0xFF, 0xFF, 0xFF)
DARK_RGB  = RGBColor(0x0D, 0x0D, 0x0D)
GREY_RGB  = RGBColor(0x7F, 0x8C, 0x8D)

BRAND_FONT = "Calibri"

# Social media buttons: (display-label, url, button-bg-colour)
SOCIAL = [
    ("in",  "https://linkedin.com/company/marketting-as-art-ai",                       "0077B5"),
    ("X",   "https://x.com/marketingasart?s=11",                                       "141414"),
    ("IG",  "https://www.instagram.com/marketingasartai?igsh=MXAyNnQ4OXQ4dXBhNw==",  "C13584"),
    ("YT",  "https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA",               "FF0000"),
    ("TT",  "https://www.tiktok.com/@marketingasart?_r=1&_t=ZS-97Dd6gnUnYn",         "141414"),
    ("f",   "https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr",             "1877F2"),
]


# ══════════════════════════════════════════════════════════════════════════════
# XML HELPERS
# ══════════════════════════════════════════════════════════════════════════════

def make_hyperlink(para, url, text,
                   color=GOLD_HEX, size_pt=None,
                   bold=False, underline=False, font=BRAND_FONT):
    """Append a live clickable hyperlink run to a paragraph."""
    r_id = para.part.relate_to(
        url, docx.opc.constants.RELATIONSHIP_TYPE.HYPERLINK, is_external=True)
    hl = OxmlElement("w:hyperlink")
    hl.set(qn("r:id"), r_id)
    r  = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")

    # font face
    rFonts = OxmlElement("w:rFonts")
    rFonts.set(qn("w:ascii"), font)
    rFonts.set(qn("w:hAnsi"), font)
    rFonts.set(qn("w:cs"),    font)
    rPr.append(rFonts)

    # colour
    col = OxmlElement("w:color")
    col.set(qn("w:val"), color)
    rPr.append(col)

    if bold:
        rPr.append(OxmlElement("w:b"))

    if underline:
        u = OxmlElement("w:u")
        u.set(qn("w:val"), "single")
        rPr.append(u)

    if size_pt:
        for tag in ("w:sz", "w:szCs"):
            sz = OxmlElement(tag)
            sz.set(qn("w:val"), str(int(size_pt * 2)))
            rPr.append(sz)

    r.append(rPr)
    t = OxmlElement("w:t")
    t.text = text
    t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    r.append(t)
    hl.append(r)
    para._p.append(hl)


def cell_bg(cell, hex_color):
    """Solid fill on a table cell."""
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(
        f'<w:shd {nsdecls("w")} w:fill="{hex_color}" w:val="clear"/>')
    tcPr.append(shd)


def no_borders(table):
    """Remove every border on a table."""
    tbl = table._tbl
    tblPr = tbl.find(qn("w:tblPr"))
    if tblPr is None:
        tblPr = OxmlElement("w:tblPr")
        tbl.insert(0, tblPr)
    tblPr.append(parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top    w:val="none" w:sz="0"/>'
        '<w:left   w:val="none" w:sz="0"/>'
        '<w:bottom w:val="none" w:sz="0"/>'
        '<w:right  w:val="none" w:sz="0"/>'
        '<w:insideH w:val="none" w:sz="0"/>'
        '<w:insideV w:val="none" w:sz="0"/>'
        '</w:tblBorders>'))


def cell_pad(cell, top=80, bottom=80, left=120, right=120):
    """Inner padding (twips) for a table cell."""
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in [("w:top", top), ("w:bottom", bottom),
                      ("w:left", left), ("w:right", right)]:
        n = OxmlElement(side)
        n.set(qn("w:w"), str(val))
        n.set(qn("w:type"), "dxa")
        tcMar.append(n)
    tcPr.append(tcMar)


def fix_cell_width(cell, inches):
    """Force an exact cell width."""
    tcPr = cell._tc.get_or_add_tcPr()
    # Remove any existing w:tcW to avoid duplicates
    for existing in tcPr.findall(qn("w:tcW")):
        tcPr.remove(existing)
    w = OxmlElement("w:tcW")
    w.set(qn("w:w"), str(int(inches * 1440)))
    w.set(qn("w:type"), "dxa")
    tcPr.append(w)


def styled_run(para, text, size_pt=11, bold=False, italic=False,
               color_rgb=None, newline=False):
    """Add a branded run to a paragraph and return it."""
    r = para.add_run(text + ("\n" if newline else ""))
    r.font.name  = BRAND_FONT
    r.font.size  = Pt(size_pt)
    r.font.bold  = bold
    r.font.italic = italic
    if color_rgb:
        r.font.color.rgb = color_rgb
    # Embed font name in XML so it survives conversion
    rPr = r._r.get_or_add_rPr()
    rFonts = OxmlElement("w:rFonts")
    for attr in ("w:ascii", "w:hAnsi", "w:cs"):
        rFonts.set(qn(attr), BRAND_FONT)
    rPr.append(rFonts)
    return r


def set_document_background(doc, hex_color):
    """
    Sets a solid page-background colour for the whole document.
    Requires Word 'displayBackgroundShape' setting to be enabled.
    """
    # Insert <w:background> as first child of <w:document>
    bg = OxmlElement("w:background")
    bg.set(qn("w:color"), hex_color)
    doc.element.insert(0, bg)

    # Tell Word to render the background
    try:
        settings = doc.settings._element
        disp = OxmlElement("w:displayBackgroundShape")
        settings.append(disp)
    except Exception:
        pass  # non-critical; skip if settings element unavailable


# ══════════════════════════════════════════════════════════════════════════════
# COMPONENT BUILDERS
# ══════════════════════════════════════════════════════════════════════════════

def build_banner(doc, width_inches=7.0):
    """
    3-column dark banner: [Brand name + tagline] | [LOGO centred] | [Classification]
    Returns the Table object.
    """
    tbl = doc.add_table(1, 3)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    no_borders(tbl)

    widths = [2.4, 2.2, 2.4]
    cells  = tbl.rows[0].cells
    for cell, w in zip(cells, widths):
        cell_bg(cell, DARK_HEX)
        cell_pad(cell, top=130, bottom=130, left=150, right=150)
        fix_cell_width(cell, w)

    # ── Left: brand name + tagline ──
    p_left = cells[0].paragraphs[0]
    p_left.alignment = WD_ALIGN_PARAGRAPH.LEFT
    styled_run(p_left, "MARKETING AS ART",
               size_pt=11.5, bold=True, color_rgb=GOLD_RGB, newline=True)
    styled_run(p_left, "Grow Like Art. Think Like AI.",
               size_pt=8, color_rgb=WHITE_RGB)

    # ── Centre: logo (exactly centred) ──
    p_centre = cells[1].paragraphs[0]
    p_centre.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if os.path.exists(LOGO_PATH):
        p_centre.add_run().add_picture(LOGO_PATH, width=Inches(0.88))
    else:
        styled_run(p_centre, "[ MAA LOGO ]",
                   size_pt=9, bold=True, color_rgb=GOLD_RGB)

    # ── Right: classification ──
    p_right = cells[2].paragraphs[0]
    p_right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    styled_run(p_right, "\nCONFIDENTIAL RESEARCH DOCUMENT",
               size_pt=8, bold=True, color_rgb=GREY_RGB)

    return tbl


def build_social_icon_row(doc):
    """
    Six clickable coloured social-media icon buttons in a single borderless row.
    Each cell = coloured square, white bold platform symbol, live hyperlink.
    """
    n   = len(SOCIAL)
    tbl = doc.add_table(1, n)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    no_borders(tbl)

    for i, (symbol, url, bg) in enumerate(SOCIAL):
        cell = tbl.rows[0].cells[i]
        cell_bg(cell, bg)
        cell_pad(cell, top=110, bottom=110, left=90, right=90)
        fix_cell_width(cell, 0.68)

        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        make_hyperlink(p, url, symbol,
                       color=WHITE_HEX, bold=True, size_pt=13)

    return tbl


def build_cover_page(doc, bg_image_path, report_title="",
                     report_subtitle="Marketing Intelligence Report · 2026"):
    """
    Renders a complete cover / back-cover page:
      • Dark navy background table (full usable width)
      • Optional background brand image
      • Company name (gold, large)
      • Tagline + slogan
      • Gold divider
      • 3-column banner (name | LOGO | classification)
      • Gold divider
      • Social media icon row
    """
    # ── Outer dark shell ──────────────────────────────────────────────────────
    outer = doc.add_table(1, 1)
    outer.alignment = WD_TABLE_ALIGNMENT.CENTER
    no_borders(outer)
    shell = outer.rows[0].cells[0]
    cell_bg(shell, NAVY_HEX)
    cell_pad(shell, top=260, bottom=260, left=260, right=260)
    fix_cell_width(shell, 7.0)

    # helper: add paragraph to the shell cell
    def sp(space_pt=8):
        p = shell.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after  = Pt(space_pt)
        return p

    # ── Brand image ───────────────────────────────────────────────────────────
    if os.path.exists(bg_image_path):
        p_img = sp(16)
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.add_run().add_picture(bg_image_path, width=Inches(6.2))
    else:
        sp(30)  # spacer if image missing

    # ── Company name ──────────────────────────────────────────────────────────
    p_name = sp(2)
    p_name.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_name, "MARKETING AS ART",
               size_pt=38, bold=True, color_rgb=GOLD_RGB)

    # ── Tagline ───────────────────────────────────────────────────────────────
    p_tag = sp(4)
    p_tag.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_tag, "Grow Like Art.  Think Like AI.",
               size_pt=14, italic=True, color_rgb=WHITE_RGB)

    # ── Slogan ────────────────────────────────────────────────────────────────
    p_sl = sp(6)
    p_sl.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_sl, "“Where Marketing Becomes Art, and Results Become Certain.”",
               size_pt=11, italic=True, color_rgb=GOLD_RGB)

    # ── Report title (optional) ───────────────────────────────────────────────
    if report_title:
        p_rt = sp(4)
        p_rt.alignment = WD_ALIGN_PARAGRAPH.CENTER
        styled_run(p_rt, report_title.upper(),
                   size_pt=16, bold=True, color_rgb=WHITE_RGB)
        p_rs = sp(10)
        p_rs.alignment = WD_ALIGN_PARAGRAPH.CENTER
        styled_run(p_rs, report_subtitle,
                   size_pt=10, italic=True, color_rgb=GREY_RGB)

    # ── Gold divider ──────────────────────────────────────────────────────────
    p_div = sp(12)
    p_div.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_div, "─" * 48, size_pt=9, color_rgb=GOLD_RGB)

    # ── Logo banner (3-col dark table, logo centred) ─────────────────────────
    # We can't call build_banner(doc) from inside a cell, so we build it manually
    # directly inside the shell cell using nested XML.
    _build_banner_in_cell(shell)

    # ── Gold divider ──────────────────────────────────────────────────────────
    p_div2 = sp(10)
    p_div2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_div2, "─" * 48, size_pt=9, color_rgb=GOLD_RGB)

    # ── "Follow Us" label ────────────────────────────────────────────────────
    p_fl = sp(6)
    p_fl.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styled_run(p_fl, "FOLLOW US", size_pt=9, bold=True, color_rgb=GREY_RGB)

    # ── Social icon row ───────────────────────────────────────────────────────
    _build_social_row_in_cell(shell)

    # ── Website hyperlink ─────────────────────────────────────────────────────
    p_web = sp(6)
    p_web.alignment = WD_ALIGN_PARAGRAPH.CENTER
    make_hyperlink(p_web, "https://marketingasart.art",
                   "marketingasart.art",
                   color=GOLD_HEX, size_pt=10, underline=True)

    # trailing spacer
    sp(4)


def _build_banner_in_cell(parent_cell):
    """
    Build the 3-column logo banner as a nested table inside parent_cell.
    python-docx does not expose cell.add_table(), so we build the XML directly.
    """
    # Create inner table XML
    inner_tbl = OxmlElement("w:tbl")

    # tblPr
    tblPr = OxmlElement("w:tblPr")
    tblStyle = OxmlElement("w:tblStyle")
    tblStyle.set(qn("w:val"), "TableGrid")
    tblPr.append(tblStyle)
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(int(6.4 * 1440)))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)
    # Remove borders
    brd = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none" w:sz="0"/><w:left w:val="none" w:sz="0"/>'
        '<w:bottom w:val="none" w:sz="0"/><w:right w:val="none" w:sz="0"/>'
        '<w:insideH w:val="none" w:sz="0"/><w:insideV w:val="none" w:sz="0"/>'
        '</w:tblBorders>')
    tblPr.append(brd)
    inner_tbl.append(tblPr)

    # One row, 3 cells
    col_widths_twips = [int(2.2*1440), int(2.0*1440), int(2.2*1440)]
    tr = OxmlElement("w:tr")

    for col_w in col_widths_twips:
        tc = OxmlElement("w:tc")
        tcPr = OxmlElement("w:tcPr")
        # width
        tcW = OxmlElement("w:tcW")
        tcW.set(qn("w:w"), str(col_w))
        tcW.set(qn("w:type"), "dxa")
        tcPr.append(tcW)
        # background
        shd = parse_xml(
            f'<w:shd {nsdecls("w")} w:fill="{DARK_HEX}" w:val="clear"/>')
        tcPr.append(shd)
        # margins
        tcMar = OxmlElement("w:tcMar")
        for side in ("w:top", "w:bottom", "w:left", "w:right"):
            m = OxmlElement(side)
            m.set(qn("w:w"), "130")
            m.set(qn("w:type"), "dxa")
            tcMar.append(m)
        tcPr.append(tcMar)
        tc.append(tcPr)

        p = OxmlElement("w:p")
        tc.append(p)
        tr.append(tc)

    inner_tbl.append(tr)
    parent_cell._tc.append(inner_tbl)

    # Now write content into the 3 cells using the Table wrapper
    from docx.table import Table as DTable
    try:
        tbl_obj = DTable(inner_tbl, parent_cell)
    except TypeError:
        try:
            tbl_obj = DTable(inner_tbl, parent_cell._tc)
        except TypeError:
            tbl_obj = DTable(inner_tbl, parent_cell._tc._parent)
    row_cells = tbl_obj.rows[0].cells

    # Left: name + tagline
    pl = row_cells[0].paragraphs[0]
    pl.alignment = WD_ALIGN_PARAGRAPH.LEFT
    styled_run(pl, "MARKETING AS ART",
               size_pt=11, bold=True, color_rgb=GOLD_RGB, newline=True)
    styled_run(pl, "Grow Like Art. Think Like AI.",
               size_pt=8, color_rgb=WHITE_RGB)

    # Centre: LOGO (exactly centred)
    pc = row_cells[1].paragraphs[0]
    pc.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if os.path.exists(LOGO_PATH):
        pc.add_run().add_picture(LOGO_PATH, width=Inches(0.88))
    else:
        styled_run(pc, "[ MAA ]", size_pt=10, bold=True, color_rgb=GOLD_RGB)

    # Right: classification
    pr = row_cells[2].paragraphs[0]
    pr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    styled_run(pr, "\nCONFIDENTIAL RESEARCH DOCUMENT",
               size_pt=8, bold=True, color_rgb=GREY_RGB)


def _build_social_row_in_cell(parent_cell):
    """
    Build 6-column social icon button row as a nested table inside parent_cell.
    """
    inner_tbl = OxmlElement("w:tbl")
    tblPr = OxmlElement("w:tblPr")
    tblStyle = OxmlElement("w:tblStyle")
    tblStyle.set(qn("w:val"), "TableGrid")
    tblPr.append(tblStyle)
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(int(4.8 * 1440)))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)
    tblPr.append(parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none" w:sz="0"/><w:left w:val="none" w:sz="0"/>'
        '<w:bottom w:val="none" w:sz="0"/><w:right w:val="none" w:sz="0"/>'
        '<w:insideH w:val="none" w:sz="0"/><w:insideV w:val="none" w:sz="0"/>'
        '</w:tblBorders>'))
    inner_tbl.append(tblPr)

    tr = OxmlElement("w:tr")
    btn_w = int(0.72 * 1440)

    for symbol, url, bg in SOCIAL:
        tc = OxmlElement("w:tc")
        tcPr = OxmlElement("w:tcPr")
        tcW = OxmlElement("w:tcW")
        tcW.set(qn("w:w"), str(btn_w))
        tcW.set(qn("w:type"), "dxa")
        tcPr.append(tcW)
        shd = parse_xml(
            f'<w:shd {nsdecls("w")} w:fill="{bg}" w:val="clear"/>')
        tcPr.append(shd)
        tcMar = OxmlElement("w:tcMar")
        for side in ("w:top", "w:bottom", "w:left", "w:right"):
            m = OxmlElement(side)
            m.set(qn("w:w"), "110")
            m.set(qn("w:type"), "dxa")
            tcMar.append(m)
        tcPr.append(tcMar)
        tc.append(tcPr)

        p = OxmlElement("w:p")
        pPr = OxmlElement("w:pPr")
        jc = OxmlElement("w:jc")
        jc.set(qn("w:val"), "center")
        pPr.append(jc)
        p.append(pPr)
        tc.append(p)
        tr.append(tc)

    inner_tbl.append(tr)
    parent_cell._tc.append(inner_tbl)

    # Write hyperlinks into each button cell
    from docx.table import Table as DTable
    try:
        tbl_obj = DTable(inner_tbl, parent_cell)
    except TypeError:
        try:
            tbl_obj = DTable(inner_tbl, parent_cell._tc)
        except TypeError:
            tbl_obj = DTable(inner_tbl, parent_cell._tc._parent)
    for i, (symbol, url, bg) in enumerate(SOCIAL):
        cell = tbl_obj.rows[0].cells[i]
        p    = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        make_hyperlink(p, url, symbol,
                       color=WHITE_HEX, bold=True, size_pt=13)


# ══════════════════════════════════════════════════════════════════════════════
# BUILD DOCUMENT
# ══════════════════════════════════════════════════════════════════════════════

doc = Document()

# Document-wide dark navy background
set_document_background(doc, NAVY_HEX)

# Page margins (cover pages override to minimal)
for sec in doc.sections:
    sec.top_margin    = Inches(0.5)
    sec.bottom_margin = Inches(0.5)
    sec.left_margin   = Inches(0.75)
    sec.right_margin  = Inches(0.75)

# Default style → Calibri, white on dark bg
normal = doc.styles["Normal"]
normal.font.name  = BRAND_FONT
normal.font.size  = Pt(11)
normal.font.color.rgb = WHITE_RGB


# ─────────────────────────────────────────────────────────────────────────────
# PAGE 1 — COVER
# ─────────────────────────────────────────────────────────────────────────────
build_cover_page(
    doc,
    bg_image_path  = PAGE1_BG,
    report_title   = "",          # leave blank for a generic template cover
    report_subtitle= "",
)
doc.add_page_break()


# ─────────────────────────────────────────────────────────────────────────────
# PAGE 2+ — LETTERHEAD (header / footer applied to section[0])
# ─────────────────────────────────────────────────────────────────────────────
sec = doc.sections[0]
sec.header_distance = Inches(0.25)
sec.footer_distance = Inches(0.25)

# ── HEADER: dark banner (name | LOGO | classification) ──────────────────────
header = sec.header
h_tbl  = header.add_table(1, 3, width=Inches(7.0))
h_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
no_borders(h_tbl)

h_widths = [2.4, 2.2, 2.4]
for hc, hw in zip(h_tbl.rows[0].cells, h_widths):
    cell_bg(hc, DARK_HEX)
    cell_pad(hc, top=130, bottom=130, left=150, right=150)
    fix_cell_width(hc, hw)

hcells = h_tbl.rows[0].cells

# Header left
hl = hcells[0].paragraphs[0]
hl.alignment = WD_ALIGN_PARAGRAPH.LEFT
styled_run(hl, "MARKETING AS ART",
           size_pt=11.5, bold=True, color_rgb=GOLD_RGB, newline=True)
styled_run(hl, "Grow Like Art. Think Like AI.",
           size_pt=8, color_rgb=WHITE_RGB)

# Header centre — LOGO exactly centred
hc_p = hcells[1].paragraphs[0]
hc_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
if os.path.exists(LOGO_PATH):
    hc_p.add_run().add_picture(LOGO_PATH, width=Inches(0.88))
else:
    styled_run(hc_p, "[ LOGO ]", size_pt=9, bold=True, color_rgb=GOLD_RGB)

# Header right
hr = hcells[2].paragraphs[0]
hr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
styled_run(hr, "\nCONFIDENTIAL RESEARCH DOCUMENT",
           size_pt=8, bold=True, color_rgb=GREY_RGB)

# ── FOOTER: dark banner (website | centre text | email) ─────────────────────
footer = sec.footer
f_tbl  = footer.add_table(1, 3, width=Inches(7.0))
f_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
no_borders(f_tbl)

f_widths = [2.4, 2.2, 2.4]
for fc, fw in zip(f_tbl.rows[0].cells, f_widths):
    cell_bg(fc, DARK_HEX)
    cell_pad(fc, top=100, bottom=100, left=150, right=150)
    fix_cell_width(fc, fw)

fcells = f_tbl.rows[0].cells

# Footer left — website hyperlink
fl = fcells[0].paragraphs[0]
fl.alignment = WD_ALIGN_PARAGRAPH.LEFT
make_hyperlink(fl, "https://marketingasart.art",
               "marketingasart.art", color=GOLD_HEX, size_pt=9)

# Footer centre — confidential text
fc_p = fcells[1].paragraphs[0]
fc_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
styled_run(fc_p, "CONFIDENTIAL  •  MAA OS  •  2026",
           size_pt=8, color_rgb=WHITE_RGB)

# Footer right — contact email
fr = fcells[2].paragraphs[0]
fr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
make_hyperlink(fr, "mailto:contact@marketingasart.art",
               "contact@marketingasart.art", color=GOLD_HEX, size_pt=9)


# ── CONTENT AREA (white box over dark background) ───────────────────────────
# A white-background table gives a clean reading surface on the dark page bg.
content_wrap = doc.add_table(1, 1)
content_wrap.alignment = WD_TABLE_ALIGNMENT.CENTER
no_borders(content_wrap)
cw_cell = content_wrap.rows[0].cells[0]
cell_bg(cw_cell, "FFFFFF")
cell_pad(cw_cell, top=300, bottom=300, left=400, right=400)
fix_cell_width(cw_cell, 6.9)

# Report title placeholder
p_h1 = cw_cell.add_paragraph()
p_h1.alignment = WD_ALIGN_PARAGRAPH.LEFT
p_h1.paragraph_format.space_before = Pt(12)
p_h1.paragraph_format.space_after  = Pt(6)
styled_run(p_h1, "REPORT TITLE",
           size_pt=22, bold=True, color_rgb=NAVY_RGB)

# Report subtitle
p_sub = cw_cell.add_paragraph()
p_sub.paragraph_format.space_after = Pt(16)
styled_run(p_sub,
           "Marketing Intelligence Report  ·  Marketing As Art  ·  2026",
           size_pt=11, italic=True, color_rgb=GOLD_RGB)

# Gold divider line
p_gd = cw_cell.add_paragraph()
p_gd.paragraph_format.space_after = Pt(14)
styled_run(p_gd, "─" * 55, size_pt=9, color_rgb=GOLD_RGB)

# Body placeholder
p_body = cw_cell.add_paragraph(
    "This document is prepared under the Marketing As Art corporate identity framework. "
    "All report content, analysis, and strategic recommendations are generated by MAA OS "
    "— 17 AI models, 5 self-learning ML layers, and 50+ integrated APIs — "
    "grounded in Ehrenberg-Bass, WARC, Kellogg, and Wharton marketing science. "
    "This document is confidential and intended solely for the named recipient."
)
p_body.paragraph_format.line_spacing = 1.2
p_body.paragraph_format.space_after  = Pt(14)
for run in p_body.runs:
    run.font.name = BRAND_FONT
    run.font.size = Pt(11)
    run.font.color.rgb = DARK_RGB

doc.add_page_break()


# ─────────────────────────────────────────────────────────────────────────────
# LAST PAGE — BACK COVER
# ─────────────────────────────────────────────────────────────────────────────
build_cover_page(
    doc,
    bg_image_path  = PAGE2_BG,
    report_title   = "GROW LIKE ART. THINK LIKE AI.",
    report_subtitle= "marketingasart.art  ·  Dubai, UAE  ·  2026",
)


# ── Save ──────────────────────────────────────────────────────────────────────
OUT = r"C:\Users\Momok\Desktop\marketing-as-art\marketing_as_art_template.docx"
doc.save(OUT)
print(f"\n[SUCCESS] Template saved to:\n  {OUT}")
