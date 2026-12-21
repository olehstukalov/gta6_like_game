extends SceneTree

var failed := false
func check(ok:bool, what:String) -> void:
	print(what," ",ok)
	if not ok: failed = true

func _initialize() -> void:
	run.call_deferred()

func run() -> void:
	var g = load("res://main.tscn").instantiate()
	root.add_child(g)
	g.selftest = true # Disable writes to the player's save slot.
	g.set_physics_process(false)
	var jobs = g.jobs
	var event := InputEventKey.new()
	event.keycode = KEY_J
	event.pressed = true
	g._unhandled_input(event)
	check(g.menu_open,"Job board opened")
	g.menu.list.get_child(1).pressed.emit()
	check(jobs.job=="doe" and not g.menu_open,"Order accepted")
	var before:int = g.cash
	g.trunk = [{"role":"doe","payout":220,"label":"Doe"}]
	g.luke.position = Vector3(75,0,-195)
	g._sell_all()
	check(g.cash==before and g.trunk.size()==1,"Remote sale refused")
	g.charger.position = Vector3(53,0,-195)
	g._sell_all()
	g._sell_all()
	check(g.cash==before+400 and jobs.completed==1 and jobs.job=="","Single payout with bonus")
	jobs.select("race")
	g.charger.driven = true
	g.charger.position = Vector3(50,0,180)
	jobs.tick(.1)
	check(jobs.checkpoint==0,"Skipped gate refused")
	for i in jobs.COURSE.size():
		var p:Vector2 = jobs.COURSE[i]
		g.charger.position = Vector3(p.x,0,p.y)
		g.charger.impact = 9 if i==3 else 0
		jobs.tick(5)
	check(jobs.job=="" and jobs.best==43,"Eight gates plus one collision penalty")
	jobs.select("race")
	jobs.tick(.1)
	g.charger.driven = false
	jobs.tick(.1)
	check(jobs.job=="" and jobs.best==43,"Exit cancels run and keeps record")
	quit(1 if failed else 0)
