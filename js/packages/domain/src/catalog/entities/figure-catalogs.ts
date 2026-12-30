const words = (list: string): readonly string[] => Object.freeze(list.trim().split(/\s+/))

const COTE_D_IVOIRE_AREAS = words(`
  abidjan yamoussoukro bas_sassandra comoe denguele goh_djiboua lacs lagunes montagnes sassandra_marahoue savanes vallee_du_bandama
  woroba zanzan dense_forest savanna coastal_strip mountain_west
`)

const COTE_D_IVOIRE_PLACES = words(`
  abidjan yamoussoukro bouake daloa korhogo san_pedro man gagnoa abengourou bondoukou odienne divo sassandra grand_bassam bingerville
  assinie grand_lahou dabou agboville kong seguela ferkessedougou katiola dimbokro aboisso tabou soubre toumodi tiassale danane boundiali
  touba guiglo duekoue bouafle adzope issia kossou taabo buyo ayame
`)

const AFRICA_AREAS = words(`
  dza ago ben bwa bfa bdi cmr cpv caf tcd com cod cog civ dji egy gnq eri swz eth gab gmb gha gin gnb ken lso lbr lby mdg mwi mli mrt mus
  mar moz nam ner nga rwa stp sen syc sle som zaf ssd sdn tza tgo tun uga zmb zwe
`)

const AFRICA_PLACES = words(`
  algiers luanda porto_novo gaborone ouagadougou gitega yaounde praia bangui ndjamena moroni kinshasa brazzaville yamoussoukro djibouti
  cairo malabo asmara mbabane addis_ababa libreville banjul accra conakry bissau nairobi maseru monrovia tripoli antananarivo lilongwe
  bamako nouakchott port_louis rabat maputo windhoek niamey abuja kigali sao_tome dakar victoria freetown mogadishu pretoria juba
  khartoum dodoma lome tunis kampala lusaka harare abidjan lagos johannesburg casablanca alexandria mombasa douala suez
`)

const WORLD_AREAS = words(`
  afg ago alb are arg arm atf aus aut aze bdi bel ben bfa bgd bgr bhs bih blr blz bol bra brn btn bwa caf can che chl chn civ cmr cod cog
  col cri cub cyp cze deu dji dnk dom dza ecu egy eri esh esp est eth fin fji flk fra gab gbr geo gha gin gmb gnb gnq grc grl gtm guy hnd
  hrv hti hun idn ind irl irn irq isl isr ita jam jor jpn kaz ken kgz khm kor kos kwt lao lbn lbr lby lka lso ltu lux lva mar mda mdg mex
  mkd mli mmr mne mng moz mrt mwi mys nam ncl ner nga nic nld nor npl nzl omn pak pan per phl png pol pri prk prt pry pse qat rou rus rwa
  sau sdn sen slb sle slv som srb ssd sur svk svn swe swz syr tcd tgo tha tjk tkm tls tto tun tur twn tza uga ukr ury usa uzb ven vnm vut
  yem zaf zmb zwe africa asia europe north_america south_america oceania
`)

const WORLD_PLACES = words(`
  pearl_harbor hiroshima nagasaki stalingrad normandy berlin london paris moscow washington tokyo rome el_alamein midway warsaw yalta
  brazzaville new_york san_francisco geneva the_hague abidjan
`)

type MapBase = { readonly areas: readonly string[]; readonly places: readonly string[] }

const MAP_BASES: ReadonlyMap<string, MapBase> = new Map([
  ["cote_d_ivoire", { areas: COTE_D_IVOIRE_AREAS, places: COTE_D_IVOIRE_PLACES }],
  ["africa", { areas: AFRICA_AREAS, places: AFRICA_PLACES }],
  ["world", { areas: WORLD_AREAS, places: WORLD_PLACES }],
])

// Les parties de chaque planche, dans l'ordre du dessin.
const PLATES: ReadonlyMap<string, readonly string[]> = new Map([
  [
    "digestive_system",
    words("mouth salivary_glands oesophagus stomach liver gallbladder pancreas small_intestine large_intestine rectum anus"),
  ],
  ["blood_smear", words("red_blood_cell neutrophil lymphocyte monocyte platelet plasma")],
  [
    "heart",
    words(
      "right_atrium left_atrium right_ventricle left_ventricle septum aorta pulmonary_artery superior_vena_cava inferior_vena_cava pulmonary_veins tricuspid_valve mitral_valve",
    ),
  ],
  ["double_circulation", words("right_heart left_heart lungs organs pulmonary_artery pulmonary_veins aorta vena_cava")],
  ["female_reproductive_system", words("ovary oviduct infundibulum uterus endometrium cervix vagina")],
  ["hiv_virus", words("envelope gp120 gp41 matrix capsid rna reverse_transcriptase")],
  ["soil_profile", words("litter humus_horizon accumulation_horizon weathered_rock bedrock roots")],
  ["root_hairs", words("collar main_root lateral_root root_hair_zone elongation_zone root_cap root_hair soil_particle soil_water")],
  ["dynamometer", words("ring tube spring scale pointer hook load")],
  ["electrolyser", words("generator vessel electrolyte anode cathode oxygen_tube hydrogen_tube oxygen hydrogen")],
  ["eudiometer", words("tube scale electrodes spark gas_mixture water trough")],
])

/** Listes fermées des aires et des lieux de chaque fond de carte, et des parties de chaque planche (ADR-0117). Vides pour un nom inconnu. */
export const FigureCatalogs = {
  MAP_BASES,
  PLATES,
  areas: (base: unknown): readonly string[] => (typeof base === "string" ? MAP_BASES.get(base)?.areas : undefined) ?? [],
  places: (base: unknown): readonly string[] => (typeof base === "string" ? MAP_BASES.get(base)?.places : undefined) ?? [],
  parts: (plate: unknown): readonly string[] => (typeof plate === "string" ? PLATES.get(plate) : undefined) ?? [],
}
