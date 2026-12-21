extends Node3D
# Group static detail by block to keep distant streets out of the draw list.
var blocks := {}
var rng := RandomNumberGenerator.new()
var box := BoxMesh.new()
var surfaces := {}

func surface(id:String, meters:float) -> StandardMaterial3D:
	if surfaces.has(id): return surfaces[id]
	var mat := StandardMaterial3D.new()
	var path := "res://detail/"+id
	mat.albedo_texture = load(path+".jpg")
	mat.normal_enabled = true
	mat.normal_texture = load(path+"_normal.jpg")
	mat.normal_scale = .65
	mat.roughness_texture = load(path+"_rough.jpg")
	mat.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_RED
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3.ONE/meters
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	surfaces[id] = mat
	return mat

func build(city:Node, data:Dictionary) -> void:
	rng.seed = 634
	var paint := StandardMaterial3D.new()
	paint.vertex_color_use_as_albedo = true
	paint.roughness = .68
	box.material = paint
	# These batches belong to the baked Costa Lucena scene.
	for item in [["Mesh11","road",5.2],["Mesh12","walk",3.6],["Mesh2","forest",5.0],["Mesh18","floor",3.4]]:
		var mesh := city.find_child(item[0],true,false) as MeshInstance3D
		mesh.material_override = surface(item[1],item[2])
	surfaces.floor.albedo_color = Color("858991")
	surfaces.floor.metallic = .35
	surfaces.forest.albedo_color = Color("999b86")
	surfaces.road.albedo_color = Color("c9cbd1")
	surfaces.walk.albedo_color = Color("cccccb")
	var trees := {}
	for c in data.circles:
		if c[3] != 10 or c[1] > -170: continue
		var loc := Vector3(c[0],0,c[1])
		var key := Vector2i(floori(loc.x/64),floori(loc.z/64))
		if not trees.has(key): trees[key] = []
		var size:float = c[2]*2
		trees[key].append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*size),loc))
	for id in ["Mesh6","Mesh7","Mesh8"]:
		city.find_child(id,true,false).hide()
	var evergreen := pine()
	var grass := undergrowth()
	for list in trees.values():
		batch(evergreen,list,420)
		var patches := []
		for tree in list:
			for k in 6:
				var pt:Vector3 = tree.origin + Vector3(rng.randf_range(-4,4),-.025,rng.randf_range(-4,4))
				if absf(pt.x-50)<7.2: continue
				var size := rng.randf_range(.48,1.58)
				patches.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*size),pt))
		if patches: batch(grass,patches,46)
	workshop()
	street_furniture(evergreen)
	lines()
	for r in data.rects:
		var w:float = r[1]-r[0]
		var d:float = r[3]-r[2]
		if w<12 or d<12 or w>39 or d>39 or r[4]<6.5 or r[4]>18: continue
		var center := Vector3((r[0]+r[1])*.5,.15,(r[2]+r[3])*.5)
		for a in 4:
			var width := w if a%2==0 else d
			var depth := d if a%2==0 else w
			var basis := Basis(Vector3.UP,a*PI*.5)
			var face := Transform3D(basis,center+basis.z*depth*.5)
			facade(face,width,floori((r[4]-.14)/3.25))
	for list in blocks.values(): batch(box,list,165)
	blocks.clear()

func batch(mesh:Mesh,list:Array,distance:float) -> void:
	var inst := MultiMeshInstance3D.new()
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.use_colors = mesh==box
	multi.mesh = mesh
	multi.instance_count = list.size()
	for i in list.size():
		if mesh==box:
			multi.set_instance_transform(i,list[i][0])
			multi.set_instance_color(i,list[i][1])
		else: multi.set_instance_transform(i,list[i])
	inst.multimesh = multi
	inst.visibility_range_end = distance
	inst.visibility_range_end_margin = 12
	add_child(inst)

func block(frame:Transform3D,local:Vector3,dims:Vector3,color:Color) -> void:
	var tr := frame.translated_local(local).scaled_local(dims)
	var key := Vector2i(floori(tr.origin.x/72),floori(tr.origin.z/72))
	if not blocks.has(key): blocks[key] = []
	blocks[key].append([tr,color.srgb_to_linear()])

func lines() -> void:
	var chalk := Color("dedacd")
	for a in 2:
		var basis := Basis(Vector3.UP,a*PI*.5)
		for i in (10 if a==0 else 7):
			for j in (6 if a==0 else 9):
				if a==0 and i==4 and j<3: continue
				var center := Vector3(i*100-450, .032, j*100-70) if a==0 else Vector3(j*100-400,.032,i*100-120)
				var frame := Transform3D(basis,center)
				for k in range(-32,33,8):
					block(frame,Vector3(0,0,k),Vector3(.14,.005,3.8),chalk)
				for s in [-1,1]:
					block(frame,Vector3(s*6.45,0,0),Vector3(.12,.005,85),"d6ae5b")
					block(frame,Vector3(s*3.3,0,-s*36),Vector3(6,.005,.35),chalk)
					for k in range(-6,7):
						block(frame,Vector3(k,0,s*39),Vector3(.48,.005,3.35),chalk)

func facade(frame:Transform3D,w:float,floors:int) -> void:
	var stone := Color("dfd0b2")
	var iron := Color("323b3e")
	var style := rng.randi_range(0,3)
	for level in floors:
		var base := level*3.25
		block(frame,Vector3(0,base+.14,0),Vector3(w,.18,.27),stone)
		for bay in int(w/3):
			var x := bay*3+1.5-w*.5
			block(frame,Vector3(x,base+.91,.07),Vector3(1.97,.11,.25),stone)
			if level==0 or (bay+style)%3!=0: continue
			block(frame,Vector3(x,base+.81,.38),Vector3(2.28,.15,.86),stone)
			for y in [1.01,1.71]:
				block(frame,Vector3(x,base+y,.78),Vector3(2.22,.047,.046),iron)
			for rail in range(-5,6):
				block(frame,Vector3(x+rail*.214,base+1.28,.78),Vector3(.025,.87,.026),iron)
			for side in [-1,1]:
				block(frame,Vector3(x+side*1.07,base+1.71,.39),Vector3(.045,.044,.78),iron)
	for side in [-1,1]:
		block(frame,Vector3(side*(w*.5-.19),floors*1.625,.058),Vector3(.092,floors*3.25,.1),iron)

func pine() -> ArrayMesh:
	var trunk := CylinderMesh.new()
	trunk.bottom_radius = .31
	trunk.top_radius = .035
	trunk.height = 9
	trunk.radial_segments = 8
	var bark := StandardMaterial3D.new()
	bark.albedo_texture = load("res://detail/bark_diff.jpg")
	bark.normal_enabled = true
	bark.normal_texture = load("res://detail/bark_nor_gl.jpg")
	bark.uv1_scale = Vector3(1,5,1)
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.append_from(trunk,0,Transform3D(Basis.IDENTITY,Vector3.UP*4.5))
	tool.set_material(bark)
	var mesh := tool.commit()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 78:
		var f := i/78.0
		var out := Vector3.RIGHT.rotated(Vector3.UP,i*2.4)
		var root := Vector3.UP*(2.25+6.6*f)
		var end := root + out*(2.95-2.58*f)*rng.randf_range(.78,1.18)+Vector3.UP*(f*1.7-.58)
		var span := out.cross(Vector3.UP)*(1.31-.91*f)
		span = span.rotated((end-root).normalized(),rng.randf_range(-.8,.8))
		for p in [Vector2(0,0),Vector2(1,0),Vector2(0,1),Vector2(0,1),Vector2(1,0),Vector2(1,1)]:
			tool.set_uv(p)
			tool.set_color(Color.WHITE*(.54+.46*f))
			tool.add_vertex(end.lerp(root,p.y)+span*(2*p.x-1))
	tool.generate_normals()
	var leaves := ShaderMaterial.new()
	leaves.shader = load("res://detail/needles.gdshader")
	leaves.set_shader_parameter("foliage",load("res://detail/twig_diff.jpg"))
	leaves.set_shader_parameter("mask",load("res://detail/twig_alpha.jpg"))
	tool.set_material(leaves)
	return tool.commit(mesh)

func street_furniture(tree:Mesh) -> void:
	var plantings := []
	var steel := Color("303940")
	var wood := Color("955837")
	for i in 9:
		for j in 6:
			var center := Vector3(i*100-400,.15,j*100-70)
			for side in [-1,1]:
				var f := Transform3D(Basis(Vector3.UP,0 if side==1 else PI),center)
				for x in [-26,26]:
					var pot := f.translated_local(Vector3(x,0,40.5))
					block(pot,Vector3(0,.19,0),Vector3(1.44,.38,1.44),"847f76")
					block(pot,Vector3(0,.39,0),Vector3(1.27,.04,1.27),"342620")
					var scale_y := rng.randf_range(.47,.67)
					plantings.append(pot.translated_local(Vector3.UP*.4).scaled_local(Vector3(.61,scale_y,.61)))
				# Curbside drain slots, bollards and slatted benches.
				for x in [-28,28]:
					block(f,Vector3(x,-.119,43.32),Vector3(1,.012,.48),steel)
					for slot in 8:
						block(f,Vector3(x-.42+slot*.12,-.11,43.32),Vector3(.044,.008,.44),"747976")
				for k in range(3):
					block(f,Vector3(33+k*2,.41,42.4),Vector3(.13,.82,.13),steel)
					block(f,Vector3(33+k*2,.72,42.4),Vector3(.14,.07,.14),"ffc470")
				for x in [-19,19]:
					for leg in [-.73,.73]:
						block(f,Vector3(x+leg,.43,41.08),Vector3(.071,.86,.07),steel)
						block(f,Vector3(x+leg,.22,41.5),Vector3(.071,.44,.07),steel)
					for b in 4:
						block(f,Vector3(x,.46,41.13+b*.125),Vector3(1.95,.065,.115),wood)
						block(f,Vector3(x,.56+b*.111,41.11),Vector3(1.95,.088,.05),wood)
				var pole := f.translated_local(Vector3(-41.9,0,41.95))
				block(pole,Vector3(0,2.52,0),Vector3(.13,5.04,.13),steel)
				block(pole,Vector3(0,.35,0),Vector3(.24,.7,.24),steel)
				block(pole,Vector3(0,4.94,1.66),Vector3(.12,.12,3.44),steel)
				block(pole,Vector3(0,4.37,3.3),Vector3(.3,1.08,.46),steel)
				for lamp in 3:
					var light := Color("171b20")
					if lamp==2: light = Color("38e7b0")
					block(pole,Vector3(-.16,4.69-lamp*.32,3.3),Vector3(.036,.205,.205),light)
					block(pole,Vector3(-.23,4.82-lamp*.32,3.3),Vector3(.2,.035,.28),steel)

	batch(tree,plantings,1200)

func undergrowth() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for blade in 95:
		var pos := Vector3(rng.randf_range(-1,1),0,rng.randf_range(-1,1))
		var width := Vector3.RIGHT.rotated(Vector3.UP,rng.randf()*TAU)*.024
		var tip := pos+width.cross(Vector3.UP)*rng.randf_range(-6,6)+Vector3.UP*rng.randf_range(.15,.55)
		st.set_color(Color("424125").srgb_to_linear())
		st.add_vertex(pos-width)
		st.add_vertex(pos+width)
		st.set_color(Color("a2a450").srgb_to_linear())
		st.add_vertex(tip)
	st.generate_normals()
	var grass := StandardMaterial3D.new()
	grass.vertex_color_use_as_albedo = true
	grass.cull_mode = BaseMaterial3D.CULL_DISABLED
	st.set_material(grass)
	return st.commit()

func workshop() -> void:
	var slab := BoxMesh.new()
	slab.size = Vector3(25.24,.016,19.3)
	slab.material = surface("floor",3.4)
	var floor_node := MeshInstance3D.new()
	floor_node.mesh = slab
	floor_node.position = Vector3(-200,.192,300)
	add_child(floor_node)
	for side in [-1,1]:
		var panel := BoxMesh.new()
		panel.size = Vector3(.04,5.35,19.34)
		panel.material = surface("wall",4.4)
		var wall := MeshInstance3D.new()
		wall.mesh = panel
		wall.position = Vector3(-200+side*12.54,2.85,300)
		add_child(wall)
	var rear := Transform3D(Basis.IDENTITY,Vector3(-200,.2,300))
	for x in [-8.7,8.7]:
		for i in 4:
			block(rear,Vector3(x,1.93+i*.5,8.91),Vector3(4.21,.06,.52),"30363b")
			for k in 9:
				var h := rng.randf_range(.16,.38)
				var c := Color("a13928") if k%3==0 else Color("737879")
				block(rear,Vector3(x-1.82+k*.45,1.97+i*.5+h*.5,8.9),Vector3(.33,h,.33),c)
		for edge in [-2,2]:
			block(rear,Vector3(x+edge,1.97,8.71),Vector3(.086,3.94,.085),"25313b")
	var ring := TorusMesh.new()
	ring.inner_radius = 3.28
	ring.outer_radius = 3.34
	var trim := StandardMaterial3D.new()
	trim.albedo_color = Color("c98c48")
	trim.metallic = .72
	trim.roughness = .27
	ring.material = trim
	var edge := MeshInstance3D.new()
	edge.mesh = ring
	edge.position = Vector3(-200,.29,301.2)
	add_child(edge)
