// ============================================================
//  Gestion de pharmacie, version 1 (JS Labo)
//  Connexion Supabase : l'URL et la clé PUBLIQUE (publishable).
//  Ne mettez jamais ici la clé "secret" ni "service_role".
// ============================================================
const SUPABASE_URL = "https://slrvrpeitoumqmhisptc.supabase.co";
const SUPABASE_KEY = "sb_publishable_EtkjQKNVRESyxeBncST0_g_q9tELCb9";

// Nombre de jours avant la péremption pour afficher une alerte
const JOURS_ALERTE = 30;

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ---------- Petits outils ----------
const $ = (id) => document.getElementById(id);

function afficherVue(nom) {
  $("view-loading").hidden = nom !== "loading";
  $("view-auth").hidden = nom !== "auth";
  $("view-app").hidden = nom !== "app";
}

function message(id, texte, type) {
  const zone = $(id);
  zone.textContent = texte || "";
  zone.className = "msg" + (type ? " is-" + type : "");
}

function traduireErreur(err) {
  const m = ((err && err.message) || "").toLowerCase();
  if (m.includes("invalid login")) return "Email ou mot de passe incorrect.";
  if (m.includes("already registered")) return "Cet email est déjà utilisé.";
  if (m.includes("at least 6")) return "Le mot de passe doit contenir au moins 6 caractères.";
  if (m.includes("valid email") || m.includes("invalid email")) return "Adresse email invalide.";
  if (m.includes("rate limit")) return "Trop de tentatives. Réessayez dans quelques minutes.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Problème de connexion internet. Réessayez.";
  return "Une erreur est survenue : " + ((err && err.message) || "inconnue");
}

function occupe(bouton, etat, texteOccupe) {
  if (etat) {
    bouton.dataset.texte = bouton.textContent;
    bouton.textContent = texteOccupe;
    bouton.disabled = true;
  } else {
    bouton.textContent = bouton.dataset.texte || bouton.textContent;
    bouton.disabled = false;
  }
}

// ---------- Dates ----------
function joursRestants(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const cible = new Date(y, m - 1, d);
  const auj = new Date();
  const debutAuj = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate());
  return Math.round((cible - debutAuj) / 86400000);
}

function formaterDate(dateStr) {
  if (!dateStr) return "non renseignée";
  const [y, m, d] = dateStr.split("-");
  return d + "/" + m + "/" + y;
}

// Retourne la liste des alertes d'un produit
function alertes(p) {
  const liste = [];
  const j = joursRestants(p.date_peremption);
  if (j !== null && j < 0) liste.push({ cle: "perime", texte: "Périmé", classe: "badge-bad" });
  else if (j !== null && j <= JOURS_ALERTE) liste.push({ cle: "bientot", texte: "Expire bientôt", classe: "badge-warn" });
  if (p.quantite <= p.seuil_alerte) liste.push({ cle: "bas", texte: "Stock bas", classe: "badge-low" });
  return liste;
}

// ---------- État ----------
let produits = [];
let enEdition = null; // id du produit modifié, ou null

// ---------- Connexion et inscription ----------
function choisirOnglet(nom) {
  const connexion = nom === "login";
  $("form-login").hidden = !connexion;
  $("form-signup").hidden = connexion;
  $("tab-login").classList.toggle("is-active", connexion);
  $("tab-signup").classList.toggle("is-active", !connexion);
}

$("tab-login").addEventListener("click", () => choisirOnglet("login"));
$("tab-signup").addEventListener("click", () => choisirOnglet("signup"));

$("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("login-email").value.trim();
  const password = $("login-password").value;
  if (!email || !password) return message("login-msg", "Remplissez l'email et le mot de passe.", "error");

  const btn = $("login-submit");
  occupe(btn, true, "Connexion…");
  message("login-msg", "");
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    $("login-password").value = "";
    await ouvrirSession(data.session);
  } catch (err) {
    message("login-msg", traduireErreur(err), "error");
  } finally {
    occupe(btn, false);
  }
});

$("form-signup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nom = $("signup-nom").value.trim();
  const ville = $("signup-ville").value.trim();
  const email = $("signup-email").value.trim();
  const password = $("signup-password").value;

  if (!nom || !ville || !email || !password) return message("signup-msg", "Remplissez tous les champs.", "error");
  if (password.length < 6) return message("signup-msg", "Le mot de passe doit contenir au moins 6 caractères.", "error");

  const btn = $("signup-submit");
  occupe(btn, true, "Création…");
  message("signup-msg", "");
  try {
    // Le nom et la ville partent avec l'inscription : la base crée la pharmacie toute seule.
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { nom, ville } },
    });
    if (error) throw error;
    $("signup-password").value = "";
    if (data.session) {
      await ouvrirSession(data.session);
    } else {
      message("signup-msg", "Compte créé. Vérifiez votre email pour confirmer, puis connectez-vous.", "ok");
    }
  } catch (err) {
    message("signup-msg", traduireErreur(err), "error");
  } finally {
    occupe(btn, false);
  }
});

$("btn-logout").addEventListener("click", async () => {
  await sb.auth.signOut();
  produits = [];
  annulerEdition();
  afficherVue("auth");
});

// ---------- Ouverture de l'espace ----------
async function ouvrirSession(session) {
  if (!session) {
    afficherVue("auth");
    return;
  }
  afficherVue("app");
  $("pharmacie-nom").textContent = "Ma pharmacie";
  $("pharmacie-ville").textContent = "";

  const { data, error } = await sb.from("pharmacies").select("nom, ville").maybeSingle();
  if (!error && data) {
    $("pharmacie-nom").textContent = data.nom;
    $("pharmacie-ville").textContent = data.ville;
  }
  await chargerProduits();
}

// ---------- Lire les produits ----------
async function chargerProduits() {
  message("list-msg", "Chargement des produits…");
  const { data, error } = await sb
    .from("produits")
    .select("id, nom, quantite, seuil_alerte, date_peremption")
    .order("date_peremption", { ascending: true, nullsFirst: false })
    .order("nom", { ascending: true });

  if (error) {
    message("list-msg", traduireErreur(error), "error");
    return;
  }
  message("list-msg", "");
  produits = data || [];
  afficher();
}

// ---------- Affichage ----------
function creer(tag, classe, texte) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
}

function afficher() {
  // Statistiques
  let perimes = 0, bientot = 0, bas = 0;
  produits.forEach((p) => {
    const cles = alertes(p).map((a) => a.cle);
    if (cles.includes("perime")) perimes++;
    if (cles.includes("bientot")) bientot++;
    if (cles.includes("bas")) bas++;
  });
  $("stat-total").textContent = produits.length;
  $("stat-perimes").textContent = perimes;
  $("stat-bientot").textContent = bientot;
  $("stat-bas").textContent = bas;

  // Filtre et recherche
  const terme = $("search").value.trim().toLowerCase();
  const filtre = $("filter").value;
  const visibles = produits.filter((p) => {
    if (terme && !p.nom.toLowerCase().includes(terme)) return false;
    if (filtre === "surveiller" && alertes(p).length === 0) return false;
    return true;
  });

  const liste = $("list");
  liste.replaceChildren();

  if (visibles.length === 0) {
    const vide = creer("li", "empty",
      produits.length === 0
        ? "Aucun produit pour l'instant. Ajoutez le premier avec le formulaire ci-dessus."
        : "Aucun produit ne correspond.");
    liste.appendChild(vide);
    return;
  }

  visibles.forEach((p) => {
    const li = creer("li", "item");
    li.appendChild(creer("h3", "", p.nom));

    const j = joursRestants(p.date_peremption);
    let detailDate = formaterDate(p.date_peremption);
    if (j !== null) {
      if (j < 0) detailDate += " (périmé depuis " + Math.abs(j) + " j)";
      else if (j === 0) detailDate += " (expire aujourd'hui)";
      else detailDate += " (dans " + j + " j)";
    }
    li.appendChild(creer("p", "meta",
      "Quantité : " + p.quantite + " · Seuil d'alerte : " + p.seuil_alerte + " · Péremption : " + detailDate));

    const badges = creer("div", "badges");
    const al = alertes(p);
    if (al.length === 0) badges.appendChild(creer("span", "badge badge-ok", "OK"));
    al.forEach((a) => badges.appendChild(creer("span", "badge " + a.classe, a.texte)));
    li.appendChild(badges);

    const actions = creer("div", "item-actions");
    const bMod = creer("button", "btn btn-ghost btn-small", "Modifier");
    bMod.type = "button";
    bMod.addEventListener("click", () => commencerEdition(p));
    const bSup = creer("button", "btn btn-danger btn-small", "Supprimer");
    bSup.type = "button";
    bSup.addEventListener("click", () => supprimerProduit(p));
    actions.append(bMod, bSup);
    li.appendChild(actions);

    liste.appendChild(li);
  });
}

$("search").addEventListener("input", afficher);
$("filter").addEventListener("change", afficher);

// ---------- Ajouter / Modifier ----------
function commencerEdition(p) {
  enEdition = p.id;
  $("form-title").textContent = "Modifier le produit";
  $("p-nom").value = p.nom;
  $("p-quantite").value = p.quantite;
  $("p-seuil").value = p.seuil_alerte;
  $("p-date").value = p.date_peremption || "";
  $("p-submit").textContent = "Enregistrer";
  $("p-cancel").hidden = false;
  message("p-msg", "");
  $("form-produit").scrollIntoView({ behavior: "smooth", block: "center" });
  $("p-nom").focus();
}

function annulerEdition() {
  enEdition = null;
  $("form-title").textContent = "Ajouter un produit";
  $("form-produit").reset();
  $("p-quantite").value = 0;
  $("p-seuil").value = 5;
  $("p-submit").textContent = "Ajouter";
  $("p-cancel").hidden = true;
  message("p-msg", "");
}

$("p-cancel").addEventListener("click", annulerEdition);

$("form-produit").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nom = $("p-nom").value.trim();
  const quantite = parseInt($("p-quantite").value, 10);
  const seuil = parseInt($("p-seuil").value, 10);
  const date = $("p-date").value || null;

  if (!nom) return message("p-msg", "Donnez un nom au produit.", "error");
  if (Number.isNaN(quantite) || quantite < 0) return message("p-msg", "La quantité doit être 0 ou plus.", "error");
  if (Number.isNaN(seuil) || seuil < 0) return message("p-msg", "Le seuil d'alerte doit être 0 ou plus.", "error");

  const donnees = { nom, quantite, seuil_alerte: seuil, date_peremption: date };
  const btn = $("p-submit");
  occupe(btn, true, "Enregistrement…");
  try {
    let reponse;
    if (enEdition) {
      reponse = await sb.from("produits").update(donnees).eq("id", enEdition);
    } else {
      reponse = await sb.from("produits").insert(donnees);
    }
    if (reponse.error) throw reponse.error;
    const etaitModif = Boolean(enEdition);
    annulerEdition();
    message("p-msg", etaitModif ? "Produit modifié." : "Produit ajouté.", "ok");
    await chargerProduits();
  } catch (err) {
    message("p-msg", traduireErreur(err), "error");
  } finally {
    occupe(btn, false);
  }
});

// ---------- Supprimer ----------
async function supprimerProduit(p) {
  if (!window.confirm("Supprimer « " + p.nom + " » ? Cette action est définitive.")) return;
  const { error } = await sb.from("produits").delete().eq("id", p.id);
  if (error) {
    message("list-msg", traduireErreur(error), "error");
    return;
  }
  if (enEdition === p.id) annulerEdition();
  await chargerProduits();
}

// ---------- Démarrage ----------
async function demarrer() {
  try {
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    await ouvrirSession(data.session);
  } catch (err) {
    afficherVue("auth");
    message("login-msg", traduireErreur(err), "error");
  }
  // Si la session se termine (autre onglet, expiration), on revient à la connexion.
  sb.auth.onAuthStateChange((evenement) => {
    if (evenement === "SIGNED_OUT") afficherVue("auth");
  });
}

demarrer();
