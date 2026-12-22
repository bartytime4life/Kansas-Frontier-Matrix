// The Kansas history stories on /kansas-through-time. Each one moves the time explorer to its year and outlines its
// counties, so the map beside the story is the released data for that year, not an illustration.
// Every statement was checked against the linked pages on 2026-12-22; docs/kansas-stories.md records what changed from
// the earlier version of these stories. Figures from the county tables are read from the data, never typed here.
import type { TimeLayerId } from "./kansas-through-time";

export type KansasStory = {
  id: string; when: string; title: string; place: string; text: string;
  /** The year and layer the map shows. mapNote says why when it is not the year of the event. */
  year: number; layer: TimeLayerId; mapNote?: string;
  /** Counties outlined on the map; the first one's figure is quoted. Empty when the story belongs to no single county. */
  counties: readonly string[];
  image?: { src: string; width: number; height: number; alt: string; caption: string; credit: string; href: string; license?: { name: string; href: string } };
  sources: readonly { label: string; href: string }[];
};

export const KANSAS_STORIES: readonly KansasStory[] = [
  {
    id: "bleeding-kansas", when: "1854–1861", title: "Bleeding Kansas", place: "Pottawatomie Creek and Osawatomie · Franklin and Miami counties",
    text: "The Kansas–Nebraska Act of 1854 opened the territory and left settlers to fight over whether it would allow slavery. In May 1856 John Brown and his followers killed five pro-slavery settlers at Pottawatomie Creek, and that August the fighting reached Osawatomie. About 56 people on both sides were killed before Kansas joined the Union as a free state on January 29, 1861.",
    year: 1856, layer: "people", mapNote: "There was no federal census of Kansas until 1860, so the map shows only the territory’s county lines.", counties: ["20059", "20121"],
    image: { src: "/history/stories/john-brown-1859.jpg", width: 688, height: 960, alt: "Sepia portrait of John Brown, standing, with a long white beard", caption: "John Brown, photographed in 1859.", credit: "Library of Congress", href: "https://www.loc.gov/pictures/item/2009633569/" },
    sources: [{ label: "National Park Service: Bleeding Kansas", href: "https://www.nps.gov/articles/bleeding-kansas.htm" }, { label: "Kansas Historical Society: Bleeding Kansas", href: "https://www.kansashistory.gov/kansapedia/bleeding-kansas/15145" }],
  },
  {
    id: "lawrence", when: "August 21, 1863", title: "The Lawrence raid", place: "Lawrence · Douglas County",
    text: "During the Civil War, William Quantrill led about 450 Confederate guerrillas into Lawrence. They killed 183 men and boys, all civilians, and burned most of the town’s buildings.",
    year: 1863, layer: "people", counties: ["20045"],
    image: { src: "/history/stories/lawrence-raid-1863.jpg", width: 960, height: 772, alt: "Engraving of mounted raiders shooting people in a street while buildings burn", caption: "An artist’s picture of the raid in Harper’s Weekly, September 5, 1863. It is an illustration, not an eyewitness record.", credit: "Library of Congress", href: "https://www.loc.gov/resource/cph.3c34452/" },
    sources: [{ label: "National Park Service: William Quantrill", href: "https://www.nps.gov/people/william-quantrill.htm" }],
  },
  {
    id: "mine-creek", when: "October 25, 1864", title: "The Battle of Mine Creek", place: "Near Pleasanton · Linn County",
    text: "Confederate General Sterling Price was retreating south from Missouri when his army was caught crossing Mine Creek. Two Union brigades, about 2,500 cavalry, broke a line of about 7,000 and captured about 600 men.",
    year: 1864, layer: "people", counties: ["20107"],
    image: { src: "/history/stories/price-raid-1864.jpg", width: 960, height: 773, alt: "Watercolor of Confederate riders driving captured Kansas militiamen on foot past a farm", caption: "Not Mine Creek itself: Samuel Reader’s 1865 watercolor of Kansas militiamen taken prisoner by Price’s army after the Battle of the Blue, three days earlier. Reader was there.", credit: "Kansas Historical Society", href: "https://www.kansashistory.gov/kansapedia/price-raid-painting/10139" },
    sources: [{ label: "Kansas Historical Society: Mine Creek Battle", href: "https://www.kansashistory.gov/kansapedia/mine-creek-battle-october-25-1864/18168" }, { label: "National Park Service: battle summary", href: "https://www.nps.gov/civilwar/search-battles-detail.htm?battleCode=KS003" }],
  },
  {
    id: "medicine-lodge", when: "October 1867", title: "The Medicine Lodge treaties", place: "Medicine Lodge Creek · Barber County",
    text: "Thousands of people gathered as the Kiowa, Comanche, Plains Apache, Cheyenne and Arapaho met a United States peace commission. The treaties signed that month moved the tribes onto reservations, with hunting rights south of the Arkansas River while the buffalo lasted. Peace did not hold: fighting resumed in August 1868.",
    year: 1867, layer: "people", mapNote: "Barber County had been drawn that February and had no census count yet.", counties: ["20007"],
    image: { src: "/history/stories/medicine-lodge-1867.jpg", width: 594, height: 366, alt: "Two engravings: a wide camp of tipis and wagons, and a speaker standing before seated commissioners and tribal leaders under trees", caption: "The camp and the council with the Kiowa and Comanche, sketched by J. Howland for Harper’s Weekly, November 16, 1867. Cropped from the page.", credit: "Library of Congress", href: "https://www.loc.gov/item/96503277/" },
    sources: [{ label: "National Park Service: Medicine Lodge Treaty", href: "https://www.nps.gov/fols/learn/historyculture/medicine-lodge-treaty.htm" }, { label: "Kansas Historical Society: Medicine Lodge Peace Treaty", href: "https://www.kansashistory.gov/kansapedia/medicine-lodge-peace-treaty/16709" }],
  },
  {
    id: "grasshoppers", when: "Summer 1874", title: "The grasshopper plague", place: "Across Kansas, worst in the new western counties",
    text: "In late July, swarms thick enough to block the sun settled on Kansas crops already dried by drought. They ate the fields, then clothing, tree bark and wooden tool handles, and left the rails too slippery for locomotives. The legislature met in a special session and approved $73,000 in bonds for aid, and other states sent food by rail.",
    year: 1874, layer: "people", mapNote: "The swarms crossed the whole state, so no single county is outlined. The map shades the 1870 census: the dark western counties had no count yet.", counties: [],
    sources: [{ label: "Kansas Historical Society: Grasshopper Plague of 1874", href: "https://www.kansashistory.gov/kansapedia/grasshopper-plague-of-1874/12070" }],
  },
  {
    id: "nicodemus", when: "1877", title: "Building Nicodemus", place: "Nicodemus · Graham County",
    text: "Six Black men from Topeka and a white developer formed a town company in 1877 to build an all-Black community on the High Plains. Most of the settlers came from Kentucky, Tennessee and Mississippi. When the railroad they had hoped for did not come, many left. Descendants still live there, and the town is a National Historic Site.",
    year: 1880, layer: "people", mapNote: "The map moves to 1880, the first census after the town was founded.", counties: ["20065"],
    image: { src: "/history/stories/nicodemus-1885.jpg", width: 960, height: 766, alt: "A crowd with horses and wagons in front of a stone church and the Williams general store", caption: "Washington Street, about 1885, with the first stone church and the Williams general store.", credit: "Historic American Buildings Survey, Library of Congress", href: "https://www.loc.gov/pictures/item/ks0077.photos.069504p" },
    sources: [{ label: "National Park Service: Nicodemus, Kansas", href: "https://www.nps.gov/places/nicodemus-kansas.htm" }, { label: "National Park Service: Nicodemus National Historic Site", href: "https://www.nps.gov/articles/nicodemus.htm" }],
  },
  {
    id: "salter", when: "April 4, 1887", title: "The first woman mayor", place: "Argonia · Sumner County",
    text: "About 20 men put Susanna Salter’s name on the Argonia ballot as a prank, without telling her. She agreed to serve if elected, won two-thirds of the vote, and became the first woman mayor in the United States. She served one year for one dollar and did not run again.",
    year: 1887, layer: "people", counties: ["20191"],
    sources: [{ label: "Kansas Historical Society: Susanna Madora Salter", href: "https://www.kansashistory.gov/p/susanna-madora-salter-first-woman-mayor/13106" }, { label: "National Park Service: Susanna Salter House", href: "https://www.nps.gov/places/susanna-salter-house.htm" }],
  },
  {
    id: "dust-bowl", when: "April 14, 1935", title: "Black Sunday in the Dust Bowl", place: "Rolla · Morton County",
    text: "After years of drought, a wall of dust crossed Kansas from north to south in one afternoon. At Dodge City it arrived at 2:49 p.m. and cut visibility to near zero. By April 24 the Weather Bureau log there attributed 17 Kansas deaths to dust pneumonia and three to suffocation.",
    year: 1935, layer: "drought", counties: ["20129"],
    image: { src: "/history/stories/rolla-dust-1935.jpg", width: 960, height: 587, alt: "A towering dark dust cloud about to cover the houses of a small town", caption: "The storm reaching Rolla, taken from the town’s 100-foot water tower. The National Archives dates the picture April 14, 1935; the note sent with it to President Roosevelt is dated May 6.", credit: "National Archives, 195691", href: "https://docsteach.org/document/dust-storm-in-rolla-kansas-050635-dear-mr-roosevelt-darkness-came-when-it-hit-us-picture-taken-from-water-tower-one-hundred-feet-high-yours-truly-chas-p-williams-photo-massive-dark-cloud-approaching-v/" },
    sources: [{ label: "National Weather Service Dodge City: Black Sunday", href: "https://www.weather.gov/ddc/BlackSunday1935" }],
  },
  {
    id: "flood-1951", when: "July 1951", title: "The great flood of 1951", place: "Topeka, Manhattan and Lawrence · Shawnee, Riley and Douglas counties",
    text: "Between July 9 and 13, 8 to 16 inches of rain fell on ground already soaked since June. On July 13 the Kansas River crested at Topeka at 40.8 feet, nearly 15 feet above flood stage. About 85,000 people left their homes, and more than a million acres went under water. The Weather Service counts 24 deaths; the Kansas Historical Society counts 28.",
    year: 1951, layer: "rivers", counties: ["20177", "20161", "20045"],
    sources: [{ label: "National Weather Service Topeka: the flood of 1951", href: "https://www.weather.gov/top/1951_flood" }, { label: "Kansas Historical Society: Flood of 1951", href: "https://www.kansashistory.gov/kansapedia/flood-of-1951/17163" }],
  },
  {
    id: "brown", when: "May 17, 1954", title: "Brown v. Board of Education", place: "Topeka · Shawnee County",
    text: "In February 1951, thirteen Topeka families recruited by the NAACP sued over the city’s segregated elementary schools. A federal court ruled against them. On May 17, 1954, the Supreme Court decided their case with others from South Carolina, Virginia and Delaware, and ruled unanimously that separate schools are “inherently unequal.”",
    year: 1954, layer: "people", counties: ["20177"],
    image: { src: "/history/stories/monroe-school-2022.jpg", width: 960, height: 720, alt: "A two-story brick school building with a National Park Service sign", caption: "Monroe School in 2022, now part of Brown v. Board of Education National Historical Park. Resized from the original.", credit: "Ser Amantio di Nicolao, Wikimedia Commons", href: "https://commons.wikimedia.org/wiki/File:Brown_v._Board_of_Education_NHP,_Topeka_unit_-_corner_view_of_Monroe_School.jpg", license: { name: "CC BY-SA 4.0", href: "https://creativecommons.org/licenses/by-sa/4.0/" } },
    sources: [{ label: "National Park Service: the Kansas case", href: "https://www.nps.gov/brvb/learn/historyculture/kansas.htm" }, { label: "National Archives: the decision", href: "https://www.archives.gov/milestone-documents/brown-v-board-of-education" }],
  },
  {
    id: "dockum", when: "July 19 – August 11, 1958", title: "The Dockum sit-in", place: "Wichita · Sedgwick County",
    text: "Students from the local NAACP Youth Council, led by Carol Parks Hahn and Ron Walters, filled the stools at the Dockum Drug Store lunch counter each day and asked to be served. After about a month the owner gave in and ended the store’s segregated policy. That was a year and a half before the better-known sit-ins in Greensboro, North Carolina.",
    year: 1958, layer: "people", counties: ["20173"],
    sources: [{ label: "Kansas Historical Society: Dockum Drug Store Sit-In", href: "https://www.kansashistory.gov/kansapedia/dockum-drug-store-sit-in/17048" }],
  },
  {
    id: "greensburg", when: "May 4, 2007", title: "The Greensburg tornado", place: "Greensburg · Kiowa County",
    text: "A tornado up to 1.7 miles wide reached the south side of Greensburg at 9:45 p.m. It killed 11 people and destroyed 961 homes and businesses. The first warning had gone out at 8:55 p.m.",
    year: 2010, layer: "people", mapNote: "The map moves to 2010, the first census after the tornado.", counties: ["20097"],
    image: { src: "/history/stories/greensburg-2007.jpg", width: 768, height: 512, alt: "A green and silver water tower lying crumpled among debris and stripped trees", caption: "What was left of Greensburg’s water tower.", credit: "National Weather Service Dodge City", href: "https://www.weather.gov/ddc/greensburgfiveyear" },
    sources: [{ label: "National Weather Service Dodge City: the rebuilding of Greensburg", href: "https://www.weather.gov/media/ddc/Greensburg_1year_later.pdf" }],
  },
];
