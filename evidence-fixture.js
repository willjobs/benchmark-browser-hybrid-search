export const evidenceRows=[
  {id:1,comment:101,topic:0,group:9,date:20250101,text:'I support stricter exhaust standards. Children at Jefferson Elementary breathe soot from diesel trucks every morning.'},
  {id:2,comment:102,topic:0,group:9,date:20250102,text:'I support stricter exhaust standards. My daughter Elena Ortiz has asthma and attends Jefferson Elementary.'},
  {id:3,comment:103,topic:0,group:9,date:20250103,text:'I support stricter exhaust standards. The agency must review the evidence before the hearing.'},
  {id:4,comment:104,topic:0,group:0,date:20250104,text:'I oppose the exhaust standards. The monitoring station next to Jefferson Elementary reports particulate levels below the threshold.'},
  {id:5,comment:105,topic:2,group:0,date:20250105,text:'I oppose the rule because updating freight trucks will impose compliance costs on small trucking companies.'},
  {id:6,comment:106,topic:1,group:0,date:20250106,text:'My family had a well contaminated with PFAS. We ask for mandatory testing for drinking-water contaminants.'},
  {id:7,comment:107,topic:1,group:0,date:20250107,text:'Dr. Maya Chen testified: “drinking water” should be tested regularly. José García also testified.'},
  {id:8,comment:108,topic:1,group:0,date:20250108,text:'I agree with the drinking water threshold and oppose a longer compliance deadline.'},
  {id:9,comment:109,topic:3,group:0,date:20250109,text:'The lake is a critical resting stop for migrating birds. Protect this habitat from development.'},
  {id:10,comment:110,topic:4,group:0,date:20250110,text:'We need affordable buses to connect rural communities. The replacement fleet should use battery power.'},
  {id:11,comment:111,topic:0,group:0,date:20250111,text:'I ask regulators to give priority to air quality. Exhaust particles are a health risk to students, as illustrated by several district reports.'},
  {id:12,comment:111,topic:1,group:0,date:20250111,text:'My second concern is the water supply: industrial chemicals have been detected in the wells east of town.'},
  {id:13,comment:111,topic:5,group:0,date:20250111,text:'Lastly, I ask the agency to redact home addresses from the online public comment docket.'},
  {id:14,comment:112,topic:5,group:0,date:20250112,text:'Making home addresses public can expose individuals to harassment. Please keep personally identifying details confidential.'},
  {id:15,comment:113,topic:4,group:0,date:20250113,text:'I am concerned about the high cost of buses as an unreliable solution to climate pollution.'},
  {id:16,comment:114,topic:0,group:0,date:20250114,text:'I support the new air pollution limits, but my concerns are about emissions from distant power plants. No school sites were studied.'}
];
export const evidenceQueries=[
  {term:'school pollution',semantic:'Children exposed to airborne diesel soot near classrooms',relevant:[1,2,4,11],filter:null},
  {term:'Elena Ortiz',semantic:'Personalized form letter about a child with asthma',relevant:[2],filter:{group:9}},
  {term:'drinking water',semantic:'Chemical contamination of household wells and tap water',relevant:[6,7,8,12],filter:{topic:1}},
  {term:'privacy',semantic:'Keep personally identifying information concealed from the public',relevant:[13,14],filter:{topic:5}},
  {term:'electric bus',semantic:'Affordable battery-powered public transportation for underserved towns',relevant:[10],filter:null},
  {term:'cost burden',semantic:'Costs of upgrading commercial vehicles for small companies',relevant:[5],filter:{topic:2}}
];
