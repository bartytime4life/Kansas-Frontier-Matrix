// How the Data page shows each released table: its short name, the columns worth reading first, and what a column holds.
// The files keep their own column names; the names here are for people. tests/data-tables.test.mjs fails when a table is
// missing or a column named here is not in its file.
export type ColumnKind = "text" | "number" | "year" | "dollars" | "percent" | "code" | "month" | "decade" | "industry" | "name" | "date" | "capitals";
export type Column = readonly [name: string, label: string, kind: ColumnKind];
export type TableView = Readonly<{ set: string; file: string; label: string; columns: readonly Column[]; /** Rows come newest first by this column. Without one they keep the file's order. */ newest?: string }>;

const county: Column = ["county", "County", "text"], year: Column = ["year", "Year", "year"];
const n = (name: string, label: string): Column => [name, label, "number"];
const view = (set: string, file: string, label: string, columns: readonly Column[], newest?: string): TableView => ({ set, file, label, columns, newest });

/** The first table of a set is the one it opens with. */
export const TABLE_VIEWS: readonly TableView[] = [
  view("climate", "county_climate_annual", "Every year since 1895", [county, year, n("temp_mean_f", "Average, °F"), n("temp_summer_mean_f", "Summer average, °F"), n("temp_max_mean_f", "Average high, °F"), n("precip_in", "Rain and snow, inches"), n("pdsi_mean", "Drought index")], "year"),
  view("climate", "county_climate_normals", "What is usual each month", [county, ["month", "Month", "month"], n("temp_mean_f", "Average, °F"), n("temp_max_mean_f", "Average high, °F"), n("precip_in", "Rain and snow, inches"), n("pdsi_mean", "Drought index")]),
  view("storms", "county_storm_summary", "Storms by county", [county, n("events", "All storm records"), n("tornado_events", "Tornado"), n("hail_events", "Hail"), n("thunderstorm_wind_events", "Thunderstorm wind"), n("flood_events", "Flood"), n("winter_events", "Winter"), ["strongest_tornado", "Strongest tornado", "text"]]),
  view("storms", "county_storm_by_decade", "Storms by decade", [county, ["decade", "Decade", "decade"], ["group", "Kind", "name"], n("events", "Records"), n("deaths", "Deaths"), n("injuries", "Injuries"), ["damage_property_usd", "Property damage", "dollars"]], "decade"),
  view("storms", "county_notable_events", "The most harmful storms", [["date", "Date", "date"], county, ["event_type", "Kind", "text"], n("deaths", "Deaths"), n("injuries", "Injuries"), ["damage_property_usd", "Property damage", "dollars"]], "date"),
  view("storms", "fema_declarations", "Federal disaster declarations", [["declaration_date", "Declared", "date"], ["declaration", "Number", "text"], ["incident_type", "Kind", "text"], ["designated_area", "Area", "text"]], "declaration_date"),
  view("rivers", "gauges", "River gauges", [["name", "Gauge", "text"], county, n("median_cfs_1991_2020", "Usual flow, cubic feet a second"), n("drainage_area_sqmi", "Land drained, square miles"), ["first_year", "First year", "year"], ["last_year", "Last year", "year"]]),
  view("rivers", "gauge_annual_flow", "Flow each year", [["site_no", "Gauge number", "code"], ["water_year", "Water year", "year"], n("mean_cfs", "Average flow, cubic feet a second"), n("days", "Days measured")], "water_year"),
  view("groundwater", "wells", "Wells", [["name", "Well", "text"], county, n("well_depth_ft", "Well depth, feet"), ["first_winter", "First winter", "year"], ["last_winter", "Last winter", "year"], n("winters", "Winters measured"), n("change_ft", "Change since the 1960s, feet")]),
  view("groundwater", "winter_levels", "Water level each winter", [["site_id", "Well number", "code"], ["winter", "Winter", "year"], n("depth_ft", "Depth to water, feet"), n("readings", "Readings")], "winter"),
  view("groundwater", "state_winter_levels", "Each winter after 2015", [["site_id", "Well number", "code"], ["winter", "Winter", "year"], n("depth_ft", "Depth to water, feet"), n("readings", "Readings")], "winter"),
  view("groundwater", "state_wells", "Wells the state still reads", [["site_id", "Well number", "code"], n("base_depth_ft_2011_2015", "Depth in 2011 to 2015, feet"), ["last_winter", "Last winter", "year"], n("shared_winters", "Winters in both records"), n("median_difference_ft", "Usual difference, feet")]),
  view("water", "watersheds", "Watersheds", [["name", "Watershed", "text"], county, n("area_sqkm", "Size, square kilometers"), ["states", "States", "text"], n("gauges", "Stream gauges")]),
  view("water", "gauges", "Stream gauges", [["name", "Gauge", "text"], county, n("drainage_area_sqmi", "Land drained, square miles"), ["discharge_begin", "First day", "date"], ["discharge_end", "Last day", "date"], ["reporting", "Still reporting", "name"]]),
  view("crops", "county_crop_years", "Every harvest", [county, year, ["crop", "Crop", "name"], n("harvested_acres", "Acres harvested"), n("production_bu", "Bushels"), n("yield_bu_per_acre", "Bushels an acre")], "year"),
  view("cattle", "county_cattle_years", "Cattle each January 1", [county, year, n("all_cattle_head", "All cattle"), n("beef_cows_head", "Beef cows"), n("milk_cows_head", "Milk cows"), n("on_feed_head", "On feed")], "year"),
  view("farms", "county_farms", "Farms in 2022", [county, n("farms_2022", "Farms"), n("land_in_farms_acres_2022", "Acres in farms"), n("harvested_acres_2022", "Acres harvested"), n("crop_sales_thousand_usd_2022", "Crop sales, $1,000s"), n("livestock_sales_thousand_usd_2022", "Livestock sales, $1,000s"), ["percent_in_farms_2022", "Land in farms", "percent"]]),
  view("population", "county_population_years", "People in each county", [county, year, n("population", "People")], "year"),
  view("population", "county_components_years", "Births, deaths and moves", [county, year, n("births", "Births"), n("deaths", "Deaths"), n("net_domestic_migration", "Moves within the U.S."), n("net_international_migration", "Moves from abroad"), n("population_change", "Change in people")], "year"),
  view("population", "kansas_population_years", "Kansas as a whole", [year, n("population", "People")], "year"),
  view("age", "county_age_summary_years", "Young, working age and older", [county, year, n("population", "People"), n("under_20", "Under 20"), n("age_20_64", "20 to 64"), n("age_65_plus", "65 and older"), n("median_age", "Median age")], "year"),
  view("age", "county_age_sex_years", "Five-year age groups", [county, year, ["age_group", "Age", "text"], n("male", "Men and boys"), n("female", "Women and girls")], "year"),
  view("age", "kansas_age_sex_years", "Kansas as a whole", [year, ["age_group", "Age", "text"], n("male", "Men and boys"), n("female", "Women and girls")], "year"),
  view("income", "county_income_years", "Income in each county", [county, year, ["median_household_income", "Middle household income", "dollars"], ["poverty_all_ages_pct", "In poverty", "percent"], ["poverty_under_18_pct", "Under 18 in poverty", "percent"]], "year"),
  view("income", "kansas_income_years", "Kansas as a whole", [year, ["median_household_income", "Middle household income", "dollars"], ["poverty_all_ages_pct", "In poverty", "percent"], ["poverty_under_18_pct", "Under 18 in poverty", "percent"]], "year"),
  view("jobs", "county_sector_years", "Jobs by industry", [county, year, ["naics", "Industry", "industry"], n("employees", "Jobs"), n("establishments", "Workplaces"), n("annual_payroll_thousands", "Pay for the year, $1,000s")], "year"),
  view("jobs", "sectors", "Industry codes", [["naics", "Code", "code"], ["sector", "Industry", "text"]]),
  view("housing", "county_permit_years", "Homes approved", [county, year, n("units_total", "New homes"), n("units_1", "Houses"), n("units_5_plus", "In buildings of 5 or more"), ["value_dollars", "Building value", "dollars"]], "year"),
  view("insurance", "county_insurance_years", "People without insurance", [county, year, ["age_group", "Age", "name"], ["income_group", "Income", "name"], n("people", "People"), n("uninsured", "Without insurance"), ["percent_uninsured", "Share without", "percent"]], "year"),
  view("earthquakes", "county_earthquakes", "Every earthquake", [["date_utc", "Date", "date"], county, n("magnitude", "Magnitude"), n("depth_km", "Depth, kilometers"), ["place", "Where", "text"]], "date_utc"),
  view("earthquakes", "county_earthquake_summary", "Earthquakes by county", [county, n("earthquakes", "Earthquakes"), n("m3_plus", "Magnitude 3 or more"), n("largest_magnitude", "Largest"), ["largest_date", "Date of the largest", "date"]]),
  view("earthquakes", "county_earthquakes_by_year", "Earthquakes by year", [county, year, n("earthquakes", "Earthquakes"), n("largest_magnitude", "Largest")], "year"),
  view("history", "county_population", "People at each census", [county, year, n("population", "People")], "year"),
  view("history", "county_versions", "How the borders changed", [["name", "County", "capitals"], ["start_date", "From", "date"], ["end_date", "To", "date"], n("area_sqmi", "Size, square miles"), ["change", "What changed", "text"]]),
  view("towns", "places", "Towns and places", [["name", "Place", "text"], ["kind", "Kind", "name"], ["status", "Status", "name"], county, ["first_counted", "First census", "year"], ["last_counted", "Last census", "year"]]),
  view("towns", "place_population", "People at each census", [["name", "Place", "text"], year, n("population", "People")], "year"),
];

export const viewsOf = (set: string) => TABLE_VIEWS.filter(item => item.set === set);
/** The table an address asks for: the one it names, or the first of its set. */
export const tableView = (set: string, file?: string | null) => viewsOf(set).find(item => item.file === file) ?? viewsOf(set)[0];
