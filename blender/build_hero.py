"""KAIEDU 첫 화면 3D 소재 제작 스크립트 (Blender / bpy).

다시 만들 때:  python3 blender/build_hero.py
  입력  blender/src/k-symbol.svg   (K 심볼 벡터 원본)
  출력  public/static/hero/kaiedu-hero.glb   (입체 K + 점·선 구 + 카메라)
        blender/out/poster.png              (3D가 안 도는 환경용 정지 그림 원본)
"""
import math
import os
import random
import re
import xml.etree.ElementTree as ET

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROOT, "blender", "src", "k-symbol.svg")
GLB = os.path.join(ROOT, "public", "static", "hero", "kaiedu-hero.glb")
POSTER = os.path.join(ROOT, "blender", "out", "poster.png")
POSTER_M = os.path.join(ROOT, "blender", "out", "poster-m.png")
NS = "{http://www.w3.org/2000/svg}"

# SVG 좌표(가로 60~600, 세로 80~640)를 높이 2짜리 3D 좌표로 옮긴다.
CX, CY, SCALE = 330.0, 360.0, 2.0 / 502.0
DEPTH = 0.34          # K의 두께
K_SCALE = 1.45        # 글자 뒤에서도 K 윤곽이 읽히도록 키운 배율
K_WIDTH = 484 * (2.0 / 502.0) * K_SCALE   # 키운 K의 가로 폭
CAM_Z, FOV_Y = 11.5, 19.5
SPHERE_R = 3.0        # 점·선 구의 반지름


def to3d(x, y, z=0.0):
    return Vector(((x - CX) * SCALE, (CY - y) * SCALE, z))


def hex_rgb(h):
    h = h.lstrip("#")
    # sRGB -> 선형 (Blender 색 속성은 선형값)
    return tuple(((int(h[i:i + 2], 16) / 255.0) ** 2.2) for i in (0, 2, 4))


def parse_path(d):
    """M/L/H/V/Q/Z 만 쓰는 단순 경로를 점 목록으로 편다."""
    tok = re.findall(r"[MLHVQZ]|-?\d+(?:\.\d+)?", d)
    pts, i, cur, cmd = [], 0, (0.0, 0.0), None
    while i < len(tok):
        if tok[i].isalpha():
            cmd = tok[i]
            i += 1
            if cmd == "Z":
                continue
        if cmd in "ML":
            cur = (float(tok[i]), float(tok[i + 1])); i += 2
            pts.append(cur)
        elif cmd == "H":
            cur = (float(tok[i]), cur[1]); i += 1
            pts.append(cur)
        elif cmd == "V":
            cur = (cur[0], float(tok[i])); i += 1
            pts.append(cur)
        elif cmd == "Q":
            c = (float(tok[i]), float(tok[i + 1])); e = (float(tok[i + 2]), float(tok[i + 3])); i += 4
            for s in range(1, 7):
                t = s / 6.0
                pts.append(((1 - t) ** 2 * cur[0] + 2 * (1 - t) * t * c[0] + t * t * e[0],
                            (1 - t) ** 2 * cur[1] + 2 * (1 - t) * t * c[1] + t * t * e[1]))
            cur = e
    return pts


def read_svg():
    root = ET.parse(SVG).getroot()
    grads = {}
    for g in root.iter(NS + "linearGradient"):
        stops = [(float(s.get("offset")), hex_rgb(s.get("stop-color"))) for s in g.iter(NS + "stop")]
        grads[g.get("id")] = (tuple(float(g.get(k)) for k in ("x1", "y1", "x2", "y2")), stops)
    shapes = []
    for p in root.findall(NS + "path"):
        gid = re.search(r"#(\w+)", p.get("fill")).group(1)
        shapes.append((p.get("id"), parse_path(p.get("d")), grads[gid]))
    traces = [parse_path(p.get("d")) for p in root.find(NS + "g[@id='circuit']").findall(NS + "path")]
    nodes = [(float(c.get("cx")), float(c.get("cy")), float(c.get("r")))
             for c in root.find(NS + "g[@id='nodes']").findall(NS + "circle")]
    return shapes, traces, nodes


def grad_color(grad, pts, x, y):
    (x1, y1, x2, y2), stops = grad
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    u = (x - min(xs)) / max(max(xs) - min(xs), 1e-6)
    v = (y - min(ys)) / max(max(ys) - min(ys), 1e-6)
    dx, dy = x2 - x1, y2 - y1
    t = max(0.0, min(1.0, ((u - x1) * dx + (v - y1) * dy) / (dx * dx + dy * dy)))
    for (o0, c0), (o1, c1) in zip(stops, stops[1:]):
        if t <= o1:
            k = (t - o0) / max(o1 - o0, 1e-6)
            return tuple(c0[j] + (c1[j] - c0[j]) * k for j in range(3))
    return stops[-1][1]


def build_k(shapes):
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    part = bm.faces.layers.int.new("part")
    for idx, (_name, pts, _grad) in enumerate(shapes):
        front = [bm.verts.new(to3d(x, y, DEPTH / 2)) for x, y in pts]
        face = bm.faces.new(front)
        ext = bmesh.ops.extrude_face_region(bm, geom=[face])
        back = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=back, vec=(0, 0, -DEPTH))
        touched = set(front) | set(back)
        for f in bm.faces:
            if all(v in touched for v in f.verts):
                f[part] = idx
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for f in bm.faces:
        _n, pts, grad = shapes[f[part]]
        # 앞면은 원래 색, 옆면과 뒷면은 어둡게 해서 두께가 읽히게 한다.
        k = 1.0 if f.normal.z > 0.5 else (0.45 if abs(f.normal.z) < 0.5 else 0.3)
        for lp in f.loops:
            p = lp.vert.co
            r, g, b = grad_color(grad, pts, p.x / SCALE + CX, CY - p.y / SCALE)
            lp[col] = (r * k, g * k, b * k, 1.0)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new("KBody")
    bm.to_mesh(me); bm.free()
    me.color_attributes.active_color = me.color_attributes["Col"]
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new("KBody", me)
    bpy.context.collection.objects.link(ob)
    return ob


def build_circuit(traces, nodes):
    z = DEPTH / 2 + 0.012
    cu = bpy.data.curves.new("CircuitCurve", "CURVE")
    cu.dimensions = "3D"; cu.bevel_depth = 0.011; cu.bevel_resolution = 1
    for pts in traces:
        sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
        for p, (x, y) in zip(sp.points, pts):
            v = to3d(x, y, z); p.co = (v.x, v.y, v.z, 1.0)
    tmp = bpy.data.objects.new("CircuitTmp", cu)
    bpy.context.collection.objects.link(tmp)
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(deps))
    bpy.data.objects.remove(tmp)
    bm = bmesh.new(); bm.from_mesh(me)
    for x, y, r in nodes:
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r * SCALE, radius2=r * SCALE, depth=0.03)
        bmesh.ops.translate(bm, verts=res["verts"], vec=to3d(x, y, z))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me2 = bpy.data.meshes.new("KCircuit"); bm.to_mesh(me2); bm.free()
    ob = bpy.data.objects.new("KCircuit", me2)
    bpy.context.collection.objects.link(ob)
    return ob


def build_network():
    random.seed(7)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=SPHERE_R)
    for v in bm.verts:
        v.co *= 1.0 + random.uniform(-0.06, 0.06)
    bmesh.ops.delete(bm, geom=list(bm.faces), context="FACES_ONLY")
    drop = [e for e in bm.edges if random.random() < 0.38]
    bmesh.ops.delete(bm, geom=drop, context="EDGES")
    me = bpy.data.meshes.new("Network"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("Network", me)
    bpy.context.collection.objects.link(ob)
    return ob


def emission_material(name, use_vertex_color, color=(1, 1, 1), strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = strength
    if use_vertex_color:
        vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], em.inputs["Color"])
    else:
        em.inputs["Color"].default_value = (*color, 1.0)
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shapes, traces, nodes = read_svg()
    k = build_k(shapes)
    circuit = build_circuit(traces, nodes)
    net = build_network()
    k.scale = circuit.scale = (K_SCALE, K_SCALE, K_SCALE)

    cam_data = bpy.data.cameras.new("HeroCamera"); cam_data.lens_unit = "FOV"; cam_data.angle = math.radians(34)
    cam = bpy.data.objects.new("HeroCamera", cam_data); cam.location = (0, 0, CAM_Z)
    bpy.context.collection.objects.link(cam); bpy.context.scene.camera = cam

    # ---- 웹용 GLB 내보내기 (재질은 웹에서 입히므로 형태와 꼭짓점 색만 담는다) ----
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    k.data.materials.append(emission_material("KBodyMat", True))
    circuit.data.materials.append(emission_material("KCircuitMat", False, (1, 1, 1), 1.6))
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format="GLB", export_apply=True, export_cameras=True,
        export_yup=False, export_normals=True, export_texcoords=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        use_mesh_edges=True, use_mesh_vertices=False, export_materials="EXPORT",
    )
    print("GLB bytes:", os.path.getsize(GLB))

    # ---- 정지 그림 렌더 (구는 선에 두께를 줘야 그림에 찍힌다) ----
    cu = bpy.data.curves.new("NetCurve", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = 0.007; cu.bevel_resolution = 0
    for e in net.data.edges:
        sp = cu.splines.new("POLY"); sp.points.add(1)
        for p, vi in zip(sp.points, e.vertices):
            co = net.data.vertices[vi].co; p.co = (co.x, co.y, co.z, 1.0)
    net_r = bpy.data.objects.new("NetRender", cu); bpy.context.collection.objects.link(net_r)
    cu.materials.append(emission_material("NetMat", False, hex_rgb("#00D9FF"), 0.5))
    bm = bmesh.new()
    for v in net.data.vertices:
        res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.022)
        bmesh.ops.translate(bm, verts=res["verts"], vec=v.co)
    dots_me = bpy.data.meshes.new("NetDots"); bm.to_mesh(dots_me); bm.free()
    dots = bpy.data.objects.new("NetDots", dots_me); bpy.context.collection.objects.link(dots)
    dots_me.materials.append(emission_material("DotMat", False, hex_rgb("#7FE9FF"), 0.9))
    net.hide_render = True
    k.rotation_euler = (math.radians(-6), math.radians(-24), 0)
    circuit.rotation_euler = k.rotation_euler
    net_r.rotation_euler = dots.rotation_euler = (math.radians(12), math.radians(20), 0)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    sc.render.film_transparent = False
    world = bpy.data.worlds.new("W"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*hex_rgb("#101417"), 1.0)
    sc.world = world
    sc.view_settings.view_transform = "Standard"
    os.makedirs(os.path.dirname(POSTER), exist_ok=True)
    sc.render.image_settings.file_format = "PNG"; sc.render.filepath = POSTER
    bpy.ops.render.render(write_still=True)
    print("poster:", POSTER)

    # 휴대폰용 세로 그림: 웹 코드와 같은 규칙으로 K를 화면 폭의 85%에 맞춘다.
    sc.render.resolution_x, sc.render.resolution_y = 720, 1280
    cam_data.sensor_fit = "VERTICAL"; cam_data.angle_y = math.radians(FOV_Y)
    view_w = 2 * CAM_Z * math.tan(math.radians(FOV_Y) / 2) * (720 / 1280)
    fit = min(1.0, 0.85 * view_w / K_WIDTH) * K_SCALE
    k.scale = circuit.scale = (fit, fit, fit)
    sc.render.filepath = POSTER_M
    bpy.ops.render.render(write_still=True)
    print("poster-m:", POSTER_M)


if __name__ == "__main__":
    main()


# 정지 그림을 웹용으로 줄이는 법:  python3 blender/shrink_posters.py
