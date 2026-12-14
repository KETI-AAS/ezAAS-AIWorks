import argparse
import json
import re
from pathlib import Path


def find_element(elements, name):
    matches = [element for element in elements if element.get("idShort") == name]
    if len(matches) > 1:
        raise ValueError(f"Multiple AAS elements named {name!r}")
    return matches[0] if matches else {}


def dimension_unit(dimension, concepts):
    references = [dimension.get("semanticId", {}), *dimension.get("supplementalSemanticIds", [])]
    units = {
        unit
        for reference in references
        for key in reference.get("keys", [])
        for specification in concepts.get(key["value"], {}).get("embeddedDataSpecifications", [])
        if (content := specification.get("dataSpecificationContent", {})).get("modelType")
        == "DataSpecificationIec61360" and (unit := content.get("unit"))
    }
    if len(units) > 1:
        raise ValueError(f"Conflicting unit definitions for {dimension['idShort']}")
    return next(iter(units), None)


def extract_inputs(aas_path):
    environment = json.loads(aas_path.read_text(encoding="utf-8-sig"))
    nameplates = [
        submodel for submodel in environment.get("submodels", [])
        if submodel.get("idShort") == "AIModelNameplateForManufacturing"
    ]
    if len(nameplates) != 1:
        raise ValueError("Expected exactly one AIModelNameplateForManufacturing submodel")
    inputs = find_element(nameplates[0].get("submodelElements", []), "Inputs").get("value", [])
    concepts = {concept["id"]: concept for concept in environment.get("conceptDescriptions", [])}
    dimensions = []
    for dimension in inputs:
        name = dimension.get("idShort", "")
        if not re.fullmatch(r"Dimension[1-9][0-9]*", name):
            continue
        fields = dimension.get("value", [])
        information = find_element(fields, "Information").get("value", "")
        column, separator, description = information.partition(":")
        if not separator or not column.strip() or not description.strip():
            raise ValueError(f"{name} Information must identify its column using 'name: description'")
        item = {"id_short": name, "column": column.strip(), "information": information}
        size = find_element(fields, "Size").get("value")
        if size is not None:
            item["size"] = int(size)
        unit = dimension_unit(dimension, concepts)
        if unit is not None:
            item["unit"] = unit
        dimensions.append(item)
    dimensions.sort(key=lambda item: int(item["id_short"].removeprefix("Dimension")))
    if not dimensions or len({item["id_short"] for item in dimensions}) != len(dimensions):
        raise ValueError("Inputs requires uniquely numbered Dimension entries")
    spec = {"columns": [item["column"] for item in dimensions], "dimensions": dimensions}
    data_type = find_element(inputs, "KindOfInput").get("value")
    if data_type:
        spec["data_type"] = data_type
    return spec, find_element(inputs, "Preprocessing").get("value")


def load_policy(aas_path, reference):
    if not reference:
        return {}
    directory = aas_path.resolve().parent
    policy_path = (directory / reference).resolve()
    if not policy_path.is_relative_to(directory) or policy_path.suffix.lower() != ".json":
        raise ValueError("Preprocessing must reference a local JSON file within the AAS directory")
    policy = json.loads(policy_path.read_text(encoding="utf-8-sig"))
    if not isinstance(policy, dict) or set(policy) != {"missing_policy"} or policy["missing_policy"] not in ("drop", "error"):
        raise ValueError("Invalid AAS preprocessing policy")
    return policy


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Print model inputs and preprocessing policy from an AAS JSON")
    parser.add_argument("aas", type=Path)
    args = parser.parse_args()
    spec, reference = extract_inputs(args.aas)
    print(json.dumps({"model_input_spec": spec, "preprocessing": load_policy(args.aas, reference)},
                     ensure_ascii=True, indent=2))
