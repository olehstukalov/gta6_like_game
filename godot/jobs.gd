extends Control
# Optional contracts. Cargo lives in the existing save, never in a second inventory.
const COURSE := [Vector2(-200,280),Vector2(-150,280),Vector2(-150,180),Vector2(50,180),Vector2(50,80),Vector2(250,80),Vector2(250,280),Vector2(50,280),Vector2(-200,280)]
const GOLD := Color("ffcb73")
const MINT := Color("7ce3c2")
const ORIGIN := Vector2(118,538)
var g
var job := ""
var best := 0.0
var completed := 0
var checkpoint := 0
var elapsed := 0.0
var penalty := 0.0
var cooldown := 0.0
var goal := Vector2.INF
var title := ""
var detail := ""
var marker: MeshInstance3D
var roles := ["doe","mature"]
var names := ["Doe","Mature buck"]
var bonus := [180,420]

func setup(game) -> void:
	g = game
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	marker = MeshInstance3D.new()
	var ring := TorusMesh.new()
	ring.inner_radius = 4.65
	ring.outer_radius = 4.84
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = GOLD
	ring.material = mat
	marker.mesh = ring
	marker.hide()
	g.add_child(marker)

func board() -> Dictionary:
	var rows := [{"header":"VERDE BUTCHER  /  Orders"}]
	for i in 2:
		var zone = g.world_data.zones[i]
		rows.append({"text":"%s   ·   %s   ·   +%d EUR" % [zone.name,names[i],bonus[i]],"act":select.bind(roles[i])})
	rows.append({"header":"OLD PORT  /  Time trial"})
	rows.append({"text":"Harbour circuit   ·   1.3 km   ·   Charger only","act":select.bind("race")})
	rows.append({"header":"Personal best   ·   %s     |     Orders filled   %d" % [("%.2f s" % best) if best>0 else "—",completed]})
	if job!="": rows.append({"text":"Cancel active job","act":select.bind("")})
	return {"rows":rows,"footer":"Orders pay a bonus on delivery. Drive through the gold rings in order. Hard impacts add 3 seconds. Selecting a job replaces your current one."}

func select(id:String) -> void:
	job = id
	checkpoint = 0
	elapsed = 0
	penalty = 0
	cooldown = 0
	marker.hide()
	if g.menu_open: g.menu.close_menu()

func sale_bonus(cargo:Array) -> int:
	var i := roles.find(job)
	if i<0: return 0
	for item in cargo:
		if item.role==job:
			job = ""
			completed += 1
			return bonus[i]
	return 0

func pos(n:Node3D) -> Vector2:
	return Vector2(n.position.x,n.position.z)

func tick(dt:float) -> void:
	visible = not g.menu_open and not g.sight.visible
	goal = Vector2.INF
	title = ""
	detail = ""
	marker.hide()
	if job=="race":
		race(dt)
	elif job in roles:
		hunt(roles.find(job))
	queue_redraw()

func hunt(i:int) -> void:
	title = "%s   ·   +%d EUR" % [names[i],bonus[i]]
	var loaded:bool = g.trunk.any(func(item):return item.role==job)
	if loaded or g.carried.get("role","")==job:
		if loaded and pos(g.charger).distance_to(pos(g.luke))>24:
			goal = pos(g.charger)
			detail = "Return to the Charger"
		else:
			var buyer:Dictionary = g._site_by_id("butcher")
			goal = Vector2(buyer.x,buyer.z)
			detail = "Deliver to Verde butcher"
		return
	var z:Dictionary = g.world_data.zones[i]
	goal = Vector2(z.x,z.z)
	detail = "Hunt in "+str(z.name)
	var nearest := INF
	for d in g.deer:
		if d.role!=job or d.harvested: continue
		var distance := pos(d).distance_to(pos(g.luke))
		if d.dead and distance<nearest:
			detail = "Hold E to harvest"
			goal = pos(d)
			nearest = distance

func race(dt:float) -> void:
	title = "HARBOUR CIRCUIT"
	goal = COURSE[checkpoint]
	var ready:bool = g.charger.driven and not g.charger.wrecked
	if checkpoint>0 and (not ready or g.dead_t>0):
		select("")
		g.say("Circuit ended. Press J to retry.")
		return
	if checkpoint==0:
		detail = "Cross the start in the Charger" if ready else "Get into the Charger"
		if not ready: goal = pos(g.charger)
	else:
		elapsed += dt
		cooldown = maxf(0,cooldown-dt)
		if g.charger.impact>5 and cooldown<=0:
			penalty += 3
			cooldown = 1.5
			g.say("Impact   +3 s")
		detail = "Gate %d / %d    %.1f s" % [checkpoint,COURSE.size()-1,elapsed+penalty]
	if not ready: return
	if pos(g.charger).distance_to(goal)<6.5:
		checkpoint += 1
		if checkpoint==COURSE.size():
			var result := elapsed+penalty
			var record := best==0 or result<best
			if record: best = result
			g.say("%s   %.2f s   ·   %.0f s penalties" % ["Personal best" if record else "Finish",result,penalty])
			select("")
			g._save_game()
			return
		goal = COURSE[checkpoint]
	marker.position = Vector3(goal.x,.068,goal.y)
	marker.show()

func text_at(at:Vector2,s:String,c:Color,sz:int) -> void:
	draw_string(ThemeDB.fallback_font,at,s,HORIZONTAL_ALIGNMENT_LEFT,-1,sz,c)

func _draw() -> void:
	if not g: return
	var here := pos(g.luke)
	var rect := Rect2(26,455,184,166)
	var zoom := .48 if g.charger.driven else .72
	draw_rect(rect,Color(.025,.055,.075,.84))
	for road in g.world_data.roads:
		var a := Vector2(road.at,road.from) if road.axis=="x" else Vector2(road.from,road.at)
		var b := Vector2(road.at,road.to) if road.axis=="x" else Vector2(road.to,road.at)
		a = ORIGIN+(a-here)*zoom
		b = ORIGIN+(b-here)*zoom
		var inner := rect.grow(-3)
		if Rect2(a,b-a).abs().grow(.1).intersects(inner):
			draw_line(a.clamp(inner.position,inner.end),b.clamp(inner.position,inner.end),Color("506066"),5)
	for c in g.police.cars:
		var pt := ORIGIN+(pos(c)-here)*zoom
		if rect.has_point(pt): draw_circle(pt,4,Color("ff685c"))
	if not g.charger.driven:
		var park := ORIGIN+((pos(g.charger)-here)*zoom).limit_length(72)
		draw_rect(Rect2(park-Vector2(4,4),Vector2(8,8)),MINT)
	if goal!=Vector2.INF:
		var delta := goal-here
		var target := ORIGIN+(delta*zoom).limit_length(73)
		draw_dashed_line(ORIGIN,target,GOLD,1.6,5)
		draw_circle(target,5,GOLD)
		draw_rect(Rect2(26,378,296,73),Color(.025,.055,.075,.88))
		text_at(Vector2(38,405),title,GOLD,17)
		text_at(Vector2(38,431),detail+"   %d m"%int(delta.length()),Color.WHITE,15)
	var nose := Vector2.UP.rotated(-g.yaw)
	draw_colored_polygon(PackedVector2Array([ORIGIN+nose*10,ORIGIN-nose*6+nose.orthogonal()*6,ORIGIN-nose*6-nose.orthogonal()*6]),Color.WHITE)
	text_at(Vector2(34,474),"N",Color.WHITE,13)
	text_at(Vector2(31,642),"[J]  JOB BOARD",GOLD,14)
