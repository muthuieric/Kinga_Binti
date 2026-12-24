from fastapi.testclient import TestClient
import sys
import os

# Add backend directory to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.nlp.classifier import classifier_engine

client = TestClient(app)

def seed_corpus(count=15):
    """Fills this test's temporary store (see conftest.py) with synthetic narratives."""
    res = client.post(f"/api/narratives/seed-corpus?count={count}")
    assert res.status_code == 200
    return res.json()

def test_health_check():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "online"
    assert "English" in data["trilingual_support"]
    assert "Swahili" in data["trilingual_support"]
    assert "Maa" in data["trilingual_support"]

def test_consent_gate_enforcement():
    """Objective 3: Verify that submissions without consent are strictly rejected (HTTP 400)."""
    payload = {
        "narrative": "Wasichana wengi wanalazimishwa kuolewa wakiwa na miaka kumi na minne.",
        "language": "Swahili",
        "age_band": "Under 18",
        "gender": "Female",
        "sub_county": "Narok North",
        "source_org": "Tareto Africa Trust",
        "label": "Child marriage",
        "consent_given": False # Missing consent
    }
    response = client.post("/api/narratives/submit", json=payload)
    assert response.status_code == 400
    assert "consent is mandatory" in response.json()["detail"].lower()

def test_swahili_fgm_submission():
    """Objective 1 & 2: Test Swahili narrative analysis for FGM discourse."""
    payload = {
        "narrative": "Katika kijiji chetu, ngariba alikuja kufanya mila ya tohara ya wasichana kabla ya sherehe ya ukeketaji.",
        "language": "Swahili",
        "age_band": "18-25",
        "gender": "Female",
        "sub_county": "Narok South",
        "source_org": "Tareto Africa Trust",
        "label": "FGM",
        "consent_given": True
    }
    response = client.post("/api/narratives/submit", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert "narrative_id" in data
    analysis = data["analysis"]
    assert analysis["prediction_label"] == "FGM"
    assert analysis["prediction_score"] > 0.5
    assert len(analysis["detected_markers"]) > 0

def test_maa_child_marriage_submission():
    """Objective 1 & 2: Test Maa narrative analysis for early betrothal and bride wealth discourse."""
    payload = {
        "narrative": "Entito ena kake eing'uaa sukulu amu eitasheyie enkaputi o inkishu pee aaku esiankiki.",
        "language": "Maa",
        "age_band": "Under 18",
        "gender": "Female",
        "sub_county": "Kajiado Central",
        "source_org": "Tareto Africa Trust",
        "label": "Child marriage",
        "consent_given": True
    }
    response = client.post("/api/narratives/submit", json=payload)
    assert response.status_code == 201
    data = response.json()
    analysis = data["analysis"]
    assert analysis["prediction_label"] == "Child marriage"
    assert any(m["term"] in ["esiankiki", "enkaputi", "inkishu"] for m in analysis["detected_markers"])

def test_advocacy_stance_detection():
    """Test counter-narrative / advocacy stance classification."""
    payload = {
        "narrative": "Tunapinga ukeketaji na tunalinda haki za watoto na haki ya mtoto wa kike kupata elimu badala ya tohara.",
        "language": "Swahili",
        "age_band": "26-35",
        "gender": "Female",
        "sub_county": "Narok North",
        "source_org": "Tareto Africa Trust",
        "label": "FGM",
        "consent_given": True
    }
    response = client.post("/api/narratives/submit", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert "Challenging" in data["analysis"]["discourse_stance"]

def test_stats_and_export():
    """Test statistics calculation and dual CSV/JSON data export."""
    seed_corpus()

    # Stats
    stats_res = client.get("/api/stats?include_synthetic=true")
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_narratives"] >= 3
    assert stats["consent_compliance_rate"] == 1.0

    # JSON Export
    export_json = client.get("/api/export?format=json&include_synthetic=true")
    assert export_json.status_code == 200
    assert len(export_json.json()) >= 3

    # CSV Export
    export_csv = client.get("/api/export?format=csv&include_synthetic=true")
    assert export_csv.status_code == 200
    assert "text/csv" in export_csv.headers["content-type"]
    assert "narrative_id" in export_csv.text

def test_backward_compatible_paper_routes():
    """Ensure original endpoints /submit and /export from the paper work seamlessly."""
    payload = {
        "narrative": "Kuozwa kwa mtoto mdogo na ndoa za mapema zinaharibu maisha yake.",
        "language": "Swahili",
        "age_band": "Under 18",
        "gender": "Female",
        "sub_county": "Kajiado East",
        "source_org": "Tareto Africa Trust",
        "label": "Child marriage",
        "consent_given": True
    }
    res_submit = client.post("/submit", json=payload)
    assert res_submit.status_code == 201

    res_export = client.get("/export?format=json")
    assert res_export.status_code == 200

def test_batch_import_and_cohens_kappa():
    """Objective 2 & 3: Test batch import from CBO, consent checking, and Cohen's Kappa evaluation."""
    batch_payload = {
        "source_org": "Tareto Africa Trust",
        "narratives": [
            {
                "narrative": "Wasichana walilazimishwa kufanyiwa ukeketaji na ngariba katika kijiji.",
                "language": "Swahili",
                "age_band": "18-25",
                "gender": "Female",
                "sub_county": "Narok North",
                "source_org": "Tareto Africa Trust",
                "label": "FGM",
                "consent_given": True
            },
            {
                "narrative": "Entito eitasheyie enkaputi o inkishu pee aaku esiankiki to olosho.",
                "language": "Maa",
                "age_band": "Under 18",
                "gender": "Female",
                "sub_county": "Kajiado Central",
                "source_org": "Tareto Africa Trust",
                "label": "Child marriage",
                "consent_given": True
            },
            {
                "narrative": "Mila hii haina ridhaa ya msimulizi kwa hivyo haipaswi kuingizwa.",
                "language": "Swahili",
                "age_band": "26-35",
                "gender": "Female",
                "sub_county": "Narok South",
                "source_org": "Tareto Africa Trust",
                "label": "Other",
                "consent_given": False # Missing consent -> rejected
            }
        ]
    }
    res = client.post("/api/narratives/batch-import", json=batch_payload)
    assert res.status_code == 201
    data = res.json()
    assert data["total_submitted"] == 3
    assert data["imported_count"] == 2
    assert data["rejected_count"] == 1
    report = data["validation_report"]
    assert "accuracy" in report
    assert "cohens_kappa" in report
    assert report["total_evaluated"] == 2

    # Corpus validation report check
    corpus_res = client.get("/api/narratives/validation-report")
    assert corpus_res.status_code == 200
    assert corpus_res.json()["total_evaluated"] >= 2

def test_corpus_seeder_and_heatmap():
    """Test synthetic corpus generator and GIS geographic risk heatmap."""
    assert seed_corpus(15)["narratives_seeded"] == 15

    map_res = client.get("/api/narratives/geographic-heatmap")
    assert map_res.status_code == 200
    data = map_res.json()
    assert len(data["data_points"]) == 11
    assert any(pt["county"] == "Narok" for pt in data["data_points"])
    assert any(pt["county"] == "Kajiado" for pt in data["data_points"])

def test_lexicon_evaluation():
    """Objective 1 & 2: the lexicon is scored on field records, without any training."""
    url = "/api/narratives/lexicon-evaluation"
    seed_corpus(30)
    # Samples only: nothing real to evaluate.
    assert client.get(url).json()["status"] == "insufficient_data"

    data = client.get(f"{url}?groups=4&include_synthetic=true").json()
    assert data["status"] == "completed"
    assert "No model is trained" in data["method"] and data["includes_synthetic"] is True
    assert [g["group"] for g in data["groups"]] == [1, 2, 3, 4]
    assert sum(g["size"] for g in data["groups"]) == data["total_evaluated"] == 30
    # The same lexicon as when the samples were stored, so the same scores as the report.
    report = client.get("/api/narratives/validation-report?include_synthetic=true").json()
    for key in ("accuracy", "macro_f1", "cohens_kappa"):
        assert data[key] == report[key]
    assert client.get("/api/narratives/kfold-benchmark").status_code in (403, 404)

def test_ethics_audit_ledger_and_revocation():
    """Objective 3: Test Ubuntu SHA-256 consent fingerprint audit ledger and right-to-be-forgotten."""
    seed_corpus()
    ledger_res = client.get("/api/ethics/audit-ledger")
    assert ledger_res.status_code == 200
    ledger_data = ledger_res.json()
    assert ledger_data["total_audited_records"] > 0
    first_record = ledger_data["audit_ledger"][0]
    assert "cryptographic_hash" in first_record
    assert len(first_record["cryptographic_hash"]) == 64  # SHA-256 hex length
    assert "ubuntu_communal_trust" in first_record["framework_compliance"]

    # Test consent revocation
    nid = first_record["narrative_id"]
    revoke_res = client.post(f"/api/ethics/withdraw-consent/{nid}")
    assert revoke_res.status_code == 200
    assert revoke_res.json()["status"] == "revoked"

    remaining = client.get("/api/ethics/audit-ledger").json()["audit_ledger"]
    assert len(remaining) == ledger_data["total_audited_records"] - 1
    assert nid not in [r["narrative_id"] for r in remaining]

def test_trilingual_lexicon_api():
    """Test lexicon retrieval and field dialect term registration."""
    lex_res = client.get("/api/lexicon")
    assert lex_res.status_code == 200
    data = lex_res.json()
    assert "english" in data
    assert "maa" in data
    assert "swahili" in data
    assert data["maa"]["total_terms"] > 0
    assert data["swahili"]["total_terms"] > 0
    assert data["english"]["total_terms"] > 0

    # Test adding term
    post_res = client.post("/api/lexicon/term", json={
        "language": "Maa",
        "category": "fgm",
        "term": "enkipoloo",
        "meaning": "Traditional girl transition rite",
        "weight": 0.88
    })
    assert post_res.status_code in [200, 201]
