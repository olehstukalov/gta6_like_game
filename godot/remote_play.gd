extends Node
# The browser may send only game controls, never desktop events.
const KEYS := [KEY_W,KEY_S,KEY_A,KEY_D,KEY_SHIFT,KEY_SPACE,KEY_E,KEY_J,KEY_V,KEY_R,KEY_H,KEY_1,KEY_2,KEY_CTRL,KEY_ESCAPE]
var peer := WebSocketPeer.new()
var held := {}
var buttons := {}
var pointer := Vector2.ZERO
var capture := AudioEffectCapture.new()
var next_frame := 0
var g

func _ready() -> void:
	g = get_parent()
	peer.outbound_buffer_size = 1000000
	var err := peer.connect_to_url("ws://127.0.0.1:18443/"+OS.get_environment("LUCENA_KEY"))
	if err != OK: get_tree().quit(1)
	AudioServer.add_bus_effect(0,capture)
	var silence := AudioEffectAmplify.new()
	silence.volume_db = -80
	AudioServer.add_bus_effect(0,silence)
	RenderingServer.frame_post_draw.connect(frame)

func _process(_dt:float) -> void:
	peer.poll()
	if peer.get_ready_state()==WebSocketPeer.STATE_CLOSED:
		get_tree().quit()
		return
	while peer.get_available_packet_count():
		var m = JSON.parse_string(peer.get_packet().get_string_from_utf8())
		if m is Array and m.size()==4: control(int(m[0]),m[1],m[2])
	if peer.get_ready_state()!=WebSocketPeer.STATE_OPEN: return
	var count := capture.get_frames_available()
	if count>0:
		var audio := capture.get_buffer(count)
		if peer.get_current_outbound_buffered_amount()<200000:
			var packet := PackedByteArray([1])
			packet.append_array(audio.to_byte_array())
			peer.send(packet)

func frame() -> void:
	if peer.get_ready_state()!=WebSocketPeer.STATE_OPEN or Time.get_ticks_msec()<next_frame: return
	if peer.get_current_outbound_buffered_amount()>150000: return
	next_frame = Time.get_ticks_msec()+32
	peer.send_text(JSON.stringify({"menu":g.menu_open,"rate":AudioServer.get_mix_rate()}))
	var picture := get_viewport().get_texture().get_image()
	peer.send(picture.save_jpg_to_buffer(.78))

func control(kind:int,a:float,b:float) -> void:
	match kind:
		0:
			if a<0 or a>=KEYS.size(): return
			var key:int = KEYS[int(a)]
			if b>0: held[key]=true
			else: held.erase(key)
			if key==KEY_ESCAPE and b>0 and g.menu_open:
				g.menu.close_menu()
				return
			var ev := InputEventKey.new()
			ev.keycode = key
			ev.physical_keycode = key
			ev.pressed = b>0
			Input.parse_input_event(ev)
		1:
			if not g.menu_open:
				var move := InputEventMouseMotion.new()
				move.relative = Vector2(a,b)
				g._unhandled_input(move)
		2:
			if int(a) not in [1,2,4,5]: return
			if g.menu_open:
				var click := InputEventMouseButton.new()
				click.position = pointer
				click.global_position = pointer
				click.button_index = int(a)
				click.pressed = b>0
				get_viewport().push_input(click,true)
			elif b>0: buttons[int(a)]=true
			else: buttons.erase(int(a))
		3:
			pointer = Vector2(a,b)
			var ev := InputEventMouseMotion.new()
			ev.position = pointer
			ev.global_position = pointer
			get_viewport().push_input(ev,true)
		4:
			for k in held.keys(): control(0,KEYS.find(k),0)
			buttons.clear()
