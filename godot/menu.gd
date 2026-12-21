class_name GameMenu
extends Control
# Minimal list menu: title, rows (each with label, optional price/detail, optional action), close button.

var title_l: Label
var list: VBoxContainer
var foot_l: Label
var build: Callable
var on_close: Callable
var shown := false

func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	var panel := PanelContainer.new()
	panel.position = Vector2(20, 100)
	panel.custom_minimum_size = Vector2(560, 520)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.06, 0.08, 0.92)
	sb.set_corner_radius_all(10)
	sb.set_content_margin_all(16)
	panel.add_theme_stylebox_override("panel", sb)
	add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 8)
	panel.add_child(v)
	title_l = Label.new()
	title_l.add_theme_font_size_override("font_size", 26)
	v.add_child(title_l)
	var sc := ScrollContainer.new()
	sc.custom_minimum_size = Vector2(520, 380)
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(sc)
	list = VBoxContainer.new()
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.add_theme_constant_override("separation", 4)
	sc.add_child(list)
	foot_l = Label.new()
	foot_l.add_theme_font_size_override("font_size", 15)
	foot_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(foot_l)
	var close := Button.new()
	close.text = "Close (Esc)"
	close.pressed.connect(close_menu)
	v.add_child(close)

func open_menu(title: String, builder: Callable, closer: Callable = Callable()) -> void:
	build = builder
	on_close = closer
	title_l.text = title
	shown = true
	visible = true
	mouse_filter = Control.MOUSE_FILTER_STOP
	refresh()

func refresh() -> void:
	for c in list.get_children():
		c.queue_free()
	var res: Dictionary = build.call()
	foot_l.text = res.get("footer", "")
	for r in res["rows"]:
		if r.has("header"):
			var h := Label.new()
			h.text = r["header"]
			h.add_theme_color_override("font_color", Color(1.0, 0.8, 0.4))
			h.add_theme_font_size_override("font_size", 18)
			list.add_child(h)
			continue
		var b := Button.new()
		b.text = r["text"]
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.tooltip_text = r.get("tip", "")
		b.disabled = r.get("disabled", false)
		if r.has("act"):
			var act: Callable = r["act"]
			b.pressed.connect(func() -> void:
				act.call()
				refresh())
		list.add_child(b)

func close_menu() -> void:
	if not shown:
		return
	shown = false
	visible = false
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	if on_close.is_valid():
		on_close.call()
