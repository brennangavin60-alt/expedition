import type { Rng } from './rng';

type Bank = { first: string[]; last: string[] };

const BANKS: Record<string, Bank> = {
  irish: {
    first: ['Aoife', 'Ciarán', 'Niamh', 'Declan', 'Sinéad', 'Eoin', 'Gráinne', 'Padraig', 'Orla', 'Fergal', 'Clodagh', 'Darragh', 'Úna', 'Colm', 'Róisín', 'Cathal', 'Maeve', 'Dónal'],
    last: ['Byrne', 'Kavanagh', 'Ó Súilleabháin', 'Brennan', 'Moloney', 'Fitzgerald', 'Nolan', 'Gallagher', 'Mac Carthaigh', 'Doherty', 'Flanagan', 'Hennessy', 'Keane', 'Lynch', 'Ní Bhriain', 'Quinlan'],
  },
  english: {
    first: ['Harriet', 'Tom', 'Priya', 'Gareth', 'Rachel', 'Oliver', 'Fiona', 'Marcus', 'Helen', 'Rory', 'Nadia', 'Simon', 'Imogen', 'Kwame', 'Joanna', 'Callum', 'Shabana', 'Douglas'],
    last: ['Ashworth', 'Pemberton', 'Okafor', 'Hughes', 'Thornton', 'Clarke', 'Rahman', 'Whitfield', 'Morgan', 'Fraser', 'Bancroft', 'Ellis', 'Patel', 'Sutherland', 'Reeve', 'Carrow'],
  },
  american: {
    first: ['Dana', 'Marcus', 'Elena', 'Brett', 'Keisha', 'Wade', 'Lauren', 'Javier', 'Colleen', 'Darnell', 'Megan', 'Russ', 'Alisha', 'Grant', 'Teresa', 'Hal'],
    last: ['Whitaker', 'Delgado', 'Hollis', 'Brooks', 'Kowalski', 'Ramirez', 'Pruitt', 'Calloway', 'Nguyen', 'Mercer', 'Haskins', 'Lindqvist', 'Barrett', 'Okoye', 'Stanton', 'Vance'],
  },
  german: {
    first: ['Katrin', 'Matthias', 'Anja', 'Jörg', 'Sabine', 'Florian', 'Ulrike', 'Tobias', 'Leonie', 'Dirk', 'Miriam', 'Stefan'],
    last: ['Brandt', 'Hoffmann', 'Kessler', 'Lindner-Voss', 'Albrecht', 'Wagner', 'Schreiber', 'Krüger', 'Neumann', 'Vogel', 'Hartmann', 'Becker'],
  },
  french: {
    first: ['Camille', 'Julien', 'Sophie', 'Mathieu', 'Élise', 'Antoine', 'Nadia', 'Guillaume', 'Claire', 'Rachid', 'Hélène', 'Thibault'],
    last: ['Lefèvre', 'Moreau', 'Garnier', 'Benali', 'Rousseau', 'Fournier', 'Chevalier', 'Laurent', 'Mercier', 'Dumas', 'Girard', 'Fabre'],
  },
  italian: {
    first: ['Giulia', 'Marco', 'Chiara', 'Luca', 'Francesca', 'Davide', 'Elena', 'Matteo', 'Silvia', 'Alessandro', 'Paola', 'Enrico'],
    last: ['Ferraro', 'Bianchi', 'Esposito', 'Conti', 'Marino', 'Gallo', 'Romano', 'Ricci', 'Lombardi', 'Moretti', 'Barbieri', 'Fontana'],
  },
  spanish: {
    first: ['Lucía', 'Javier', 'Carmen', 'Álvaro', 'Marta', 'Sergio', 'Elena', 'Pablo', 'Nuria', 'Diego', 'Inés', 'Raúl'],
    last: ['García Ortega', 'Navarro', 'Romero', 'Iglesias', 'Castillo', 'Medina', 'Herrera', 'Vidal', 'Morales', 'Santos', 'Delgado', 'Ruiz'],
  },
  greek: {
    first: ['Eleni', 'Nikos', 'Maria', 'Giorgos', 'Katerina', 'Dimitris', 'Sofia', 'Kostas', 'Anna', 'Yannis', 'Despina', 'Stavros'],
    last: ['Papadakis', 'Georgiou', 'Konstantinou', 'Alexiou', 'Vlachos', 'Nikolaidis', 'Karras', 'Mavridis', 'Antoniou', 'Petridis', 'Lambrou', 'Stathis'],
  },
  portuguese: {
    first: ['Inês', 'João', 'Mariana', 'Tiago', 'Beatriz', 'Rui', 'Catarina', 'Miguel', 'Sofia', 'Nuno', 'Rita', 'Pedro'],
    last: ['Ferreira', 'Costa', 'Rodrigues', 'Almeida', 'Carvalho', 'Pinto', 'Sousa', 'Ribeiro', 'Martins', 'Lopes', 'Teixeira', 'Moura'],
  },
  dutch: {
    first: ['Sanne', 'Joost', 'Femke', 'Bram', 'Lotte', 'Pieter', 'Ilse', 'Ruben', 'Marieke', 'Daan', 'Esther', 'Wouter'],
    last: ['de Vries', 'Bakker', 'Visser', 'van Dijk', 'Mulder', 'Smit', 'de Groot', 'Bosman', 'Meijer', 'Hendriks', 'van Leeuwen', 'Dekker'],
  },
  swedish: {
    first: ['Ebba', 'Anders', 'Karin', 'Johan', 'Linnea', 'Magnus', 'Sara', 'Henrik', 'Elin', 'Oskar', 'Maja', 'Fredrik'],
    last: ['Lindqvist', 'Andersson', 'Bergström', 'Holm', 'Nyberg', 'Sjöberg', 'Ekström', 'Lund', 'Wallin', 'Forsberg', 'Åberg', 'Dahl'],
  },
  polish: {
    first: ['Agnieszka', 'Piotr', 'Katarzyna', 'Tomasz', 'Magdalena', 'Paweł', 'Joanna', 'Krzysztof', 'Ewa', 'Marcin', 'Anna', 'Jakub'],
    last: ['Nowak', 'Kowalczyk', 'Wiśniewska', 'Zieliński', 'Lewandowska', 'Kamiński', 'Wójcik', 'Szymański', 'Dąbrowska', 'Mazur', 'Krawczyk', 'Jankowski'],
  },
  japanese: {
    first: ['Yuko', 'Hiroshi', 'Aiko', 'Takeshi', 'Naomi', 'Kenji', 'Emi', 'Daisuke', 'Sachiko', 'Ryo', 'Mariko', 'Shinji'],
    last: ['Tanaka', 'Watanabe', 'Kobayashi', 'Yamamoto', 'Nakamura', 'Inoue', 'Kato', 'Sasaki', 'Matsumoto', 'Hayashi', 'Kimura', 'Fujita'],
  },
  argentine: {
    first: ['Florencia', 'Martín', 'Valeria', 'Gustavo', 'Carolina', 'Diego', 'Lorena', 'Federico', 'Paula', 'Hernán', 'Mariela', 'Sebastián'],
    last: ['Fernández', 'Gómez', 'Rossi', 'Domínguez', 'Acosta', 'Benítez', 'Sosa', 'Pereyra', 'Ferrari', 'Quiroga', 'Ledesma', 'Villalba'],
  },
};

const BY_COUNTRY: Record<string, string> = {
  ireland: 'irish',
  uk: 'english',
  usa: 'american',
  canada: 'american',
  australia: 'english',
  germany: 'german',
  france: 'french',
  italy: 'italian',
  spain: 'spanish',
  greece: 'greek',
  portugal: 'portuguese',
  netherlands: 'dutch',
  sweden: 'swedish',
  poland: 'polish',
  japan: 'japanese',
  argentina: 'argentine',
};

export function bankFor(countryId: string): Bank {
  const base = countryId.split('-')[0];
  return BANKS[BY_COUNTRY[base] ?? 'english'];
}

export function makeNames(countryId: string, rng: Rng, n: number, exclude: string[] = []): string[] {
  const bank = bankFor(countryId);
  const used = new Set(exclude);
  const out: string[] = [];
  let guard = 0;
  while (out.length < n && guard++ < 500) {
    const name = `${rng.pick(bank.first)} ${rng.pick(bank.last)}`;
    const surname = name.split(' ').slice(1).join(' ');
    if (used.has(name) || out.some((o) => o.endsWith(surname))) continue;
    used.add(name);
    out.push(name);
  }
  return out;
}
