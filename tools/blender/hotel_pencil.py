"""Moon Tower blacklight plates. Tower-kit slots retain their object-fitted drawing UVs."""
ROOMS = set('garden lobby bar diner lounge pool lostproperty laundry corridor songwriter nightclerk porch doublebooking insomniac'.split())

PLATES = {
    'moquette': ('carpet', 'carpet_scallop', 'oxblood', 'gr_swirl_carpet', 'gr_greek_carpet'),
    'jade': ('jade_enamel', 'jade_top', 'door_paint', 'gr_porch_paint'),
    'iron': ('crimson_panel', 'iron_crimson'),
    'brass': ('brass', 'patinated_bronze'),
    'cobalt': ('cobalt_enamel', 'gr_quilt_navy'),
    'pool': ('tile_teal', 'gr_jade_tile', 'gr_teal_slab'),
    'linen': ('linen', 'linen_stripe', 'gr_mattress_stripe'),
    'brocade': ('wallpaper_plum', 'umbrella_cloth', 'gr_swirl_bedspread'),
    'flags': ('floor_gallery', 'tile_crimson', 'gr_crimson_tile'),
    'checker': ('tile_checker',),
    'moonflower': ('gr_jade_plaster', 'gr_rose_paper'),
    'silk': ('gr_pink_sheer',),
    'velvet': ('velvet_rust', 'velvet_crimson'),
    'timber': ('wood_dark', 'wood_red', 'gr_crimson_boards'),
    'plaster': ('wall_plaster', 'plaster_dark', 'gr_void_hatch', 'gr_teal_peel'),
    'paper': ('paper',),
}
SLOTS = {slot: plate for plate, slots in PLATES.items() for slot in slots}
ROOM_SLOTS = {
    ('bar', 'wood_red'): 'relief',
    ('lostproperty', 'floor_gallery'): 'aisle',
    ('lostproperty', 'wallpaper_plum'): 'plaster',
    ('lounge', 'wallpaper_plum'): 'plaster',
    ('porch', 'gr_porch_paint'): 'moonflower',
}


def treatment(room, name):
    if room not in ROOMS:
        return None
    slot = name.split('.')[0].removeprefix('t_')
    if slot.startswith('channel_'):
        kind, plate = 'screen', slot
    elif slot == 'cloth_pinksheet':
        kind, plate = 'cloth', 'silk'
    else:
        plate = ROOM_SLOTS.get((room, slot), SLOTS.get(slot))
        if not plate:
            return None
        kind = 'tower:' + slot
    return kind, 'tower/blacklight/' + plate, 'albedo', 1.0
